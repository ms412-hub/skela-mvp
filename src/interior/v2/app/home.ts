// 건물 목록 화면: 피그마의 파일 목록처럼, 건물마다 따로 만들고 골라서 들어간다
import * as P from '../../Plan.ts'
import { makeCamera } from '../camera.ts'
import { sampleProject } from '../sample.ts'
import { BUILDING_TEMPLATES, findBuildingTemplate } from '../projectTemplates.ts'
import * as L from '../library.ts'
import { S, kv, importedOld } from './state.ts'
import { $, esc, toast } from './dom.ts'
import { renderImage } from './exporter.ts'
import { rebuild } from './scene.ts'
import { resetHistory, syncPlan } from './store.ts'
import { fit, setView } from './view.ts'
import { renderPanels } from './panels.ts'
import { endWall } from './input.ts'
import { syncThemeButtons, themeSegHtml } from './theme.ts'

const KIND_LABEL: Record<L.Entry['kind'], string> = { apartment: '아파트', house: '주택', custom: '내 건물' }
let homeEl: HTMLElement | null = null
let picking = false // 새 건물 템플릿 고르는 중
let toldImport = false
let armedDelete: string | null = null // 삭제를 한 번 누른 건물 (한 번 더 누르면 삭제)

const fmtDate = (t: number) => { const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

// 지금 건물의 미리보기 그림(1층 아이소메트릭)을 만들어 목록에 넣는다
async function makeThumb() {
  try {
    const fl = S.project.floors[0]
    const cam = makeCamera('iso', 'thumb', 'thumb', fl.id, P.planBounds(fl.plan), '16:9')
    const cv = await renderImage(cam, { format: 'png', transparent: false }, 320, 180)
    L.setThumb(kv, S.buildingId, cv.toDataURL('image/jpeg', 0.8))
  } catch { /* 그림을 못 만들면 자리표시로 둔다 */ }
}

export function openBuilding(id: string) {
  const p = L.loadBuilding(kv, id)
  if (!p) { toast('이 건물을 열지 못했어요.'); return }
  S.buildingId = id
  L.setCurrent(kv, id)
  S.project = p
  syncPlan()
  resetHistory(p)
  S.sel = null; S.stack = false
  endWall()
  if (S.view === 'walk' || S.view === 'cam') setView('3d')
  rebuild(); fit(); renderPanels()
  closeHome()
  toast(`'${p.name}'을(를) 열었어요.`)
}

function render() {
  if (!homeEl) return
  const list = L.listBuildings(kv)
  const cards = list.map((e) => `
    <article class="rs-bcard${e.id === S.buildingId ? ' current' : ''}" data-bid="${e.id}">
      <button class="rs-bthumb" data-hopen="${e.id}" aria-label="${esc(e.name)} 열기">${e.thumb ? `<img src="${e.thumb}" alt="" />` : `<span>${KIND_LABEL[e.kind]}</span>`}</button>
      <div class="rs-bbody">
        <input class="rs-bname" data-hname="${e.id}" value="${esc(e.name)}" aria-label="건물 이름" maxlength="40" />
        <p class="rs-bmeta"><span class="rs-kind ${e.kind}">${KIND_LABEL[e.kind]}</span> ${e.floors}개 층 · ${fmtDate(e.updatedAt)}${e.id === S.buildingId ? ' · 지금 연 건물' : ''}</p>
        <div class="rs-bact">
          <button class="rs-btn primary" data-hopen="${e.id}">열기</button>
          <button class="rs-btn" data-hdup="${e.id}">복제</button>
          <button class="rs-btn danger" data-hdel="${e.id}">${armedDelete === e.id ? '정말 삭제' : '삭제'}</button>
        </div>
      </div>
    </article>`).join('')
  const picker = picking ? `
    <section class="rs-hpick" aria-label="새 건물 템플릿">
      <h2>무엇으로 시작할까요?</h2>
      <div class="rs-hpick-grid">${BUILDING_TEMPLATES.map((t) => `<button class="rs-hpick-item" data-hnew="${t.id}"><span class="rs-kind ${t.kind}">${KIND_LABEL[t.kind]}</span><b>${esc(t.name)}</b><small>${esc(t.desc)}</small></button>`).join('')}</div>
      <button class="rs-btn" data-hcancel>취소</button>
    </section>` : ''
  homeEl.innerHTML = `
    <header class="rs-hhead">
      <div class="rs-brand">아르키 빌드 <span class="rs-badge">내 건물</span></div>
      <span class="rs-spacer"></span>
      <button class="rs-btn primary" data-hpick>+ 새 건물</button>
      <button class="rs-btn" data-hback>← 편집으로 돌아가기</button>
      ${themeSegHtml()}
    </header>
    <p class="rs-note rs-hnote">건물마다 따로 저장돼요. 하나를 열면 그 건물만 편집해요. 이름은 카드에서 바로 고칠 수 있어요.</p>
    ${picker}
    <div class="rs-bgrid">${cards}</div>`
  syncThemeButtons()
}

export function openHome() {
  if (!homeEl) return
  picking = false; armedDelete = null
  homeEl.hidden = false
  render()
  // 지금 건물 그림은 화면을 띄운 뒤 만든다(기다리지 않게)
  void makeThumb().then(render)
  // 예전 방식으로 저장돼 있던 작업을 가져왔으면 한 번 알려 준다
  if (importedOld.length && !toldImport) { toldImport = true; toast(`예전에 작업하던 건물 ${importedOld.length}개를 목록에 가져왔어요. 이름 끝에 "예전 작업"이 붙어 있어요.`) }
}
function closeHome() { if (homeEl) homeEl.hidden = true }

export function initHome() {
  homeEl = document.createElement('div')
  homeEl.className = 'rs-home'
  homeEl.id = 'rs-home'
  homeEl.hidden = true
  document.body.appendChild(homeEl)
  $('rs-home-btn').addEventListener('click', openHome)
  homeEl.addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLElement>('button')
    if (!b) return
    const d = b.dataset
    if (d.hopen) { openBuilding(d.hopen); return }
    if ('hback' in d) { closeHome(); return }
    if ('hpick' in d) { picking = true; render(); return }
    if ('hcancel' in d) { picking = false; render(); return }
    if (d.hnew) {
      const t = findBuildingTemplate(d.hnew)
      if (!t) return
      const id = L.createBuilding(kv, t.build(), t.kind, Date.now())
      openBuilding(id)
      if (t.id === 'blank') toast('빈 땅이에요. 벽 도구(L)로 벽을 그리거나, 방 도구(M)로 바닥을 두 번 눌러 방을 만들어요.')
      return
    }
    if (d.hdup) { L.duplicateBuilding(kv, d.hdup, Date.now()); render(); toast('복제했어요.'); return }
    if (d.hdel) {
      if (armedDelete !== d.hdel) { armedDelete = d.hdel; render(); return }
      armedDelete = null
      const wasCurrent = d.hdel === S.buildingId
      L.deleteBuilding(kv, d.hdel)
      if (wasCurrent) {
        // 지금 연 건물을 지웠으면 남은 건물(없으면 예시)을 뒤에서 열어 둔다
        const next = L.ensureLibrary(kv, () => null, sampleProject, 'apartment', Date.now())
        const p = L.loadBuilding(kv, next)
        if (p) { S.buildingId = next; S.project = p; syncPlan(); resetHistory(p); S.sel = null; S.stack = false; rebuild(); fit(); renderPanels() }
      }
      render()
      toast('삭제했어요.')
    }
  })
  // 이름 고치기: Enter나 칸을 벗어나면 저장
  const saveName = (inp: HTMLInputElement) => {
    const id = inp.dataset.hname
    if (!id) return
    if (L.renameBuilding(kv, id, inp.value, Date.now())) {
      if (id === S.buildingId) { S.project = { ...S.project, name: inp.value.trim().slice(0, 40) }; renderPanels() }
    }
    render()
  }
  homeEl.addEventListener('change', (ev) => { const t = ev.target as HTMLInputElement; if (t.dataset.hname) saveName(t) })
  homeEl.addEventListener('keydown', (ev) => { const t = ev.target as HTMLInputElement; if (ev.key === 'Enter' && t.dataset.hname) t.blur(); if (ev.key === 'Escape' && !homeEl!.hidden) closeHome() })
}
export const homeOpen = () => !!homeEl && !homeEl.hidden
