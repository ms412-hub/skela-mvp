// 하우징 시험판 화면: 시간대 조명 버튼, 손님 부탁 미션 패널
import { emptyPlan } from '../../Plan.ts'
import { CLIENT, TIMES, TIME_ORDER, missionSteps, type MissionFlags, type TimeOfDay } from '../housing.ts'
import { S, TOD_KEY } from './state.ts'
import { applyTheme, rebuild } from './scene.ts'
import { commit, select } from './store.ts'
import { keepInView, toast } from './dom.ts'
import { fit } from './view.ts'
import { setTool } from './input.ts'
import { CATALOG_V2, CATEGORY_NAME, PACK_NAME, ROOM_NAME, ROOM_ORDER, furnitureTypeV2, matchType, type Category, type FurnitureTypeV2, type Pack, type Room } from '../catalog2.ts'
import { watchThumbs } from './thumbs.ts'
import { renderPanels } from './panels.ts'
import { DETAILS, DETAIL_NAME, DETAIL_READY, MODELS_KEY, type Detail } from './models.ts'

const ICON: Record<TimeOfDay, string> = { morning: '🌅', day: '☀️', evening: '🌇', night: '🌙' }
export function todHtml(): string {
  return `<div class="rs-tod" id="rs-tod" role="group" aria-label="시간대 조명" hidden>${TIME_ORDER.map((t) => `<button data-tod="${t}" aria-pressed="false" title="${TIMES[t].label} 조명${TIMES[t].lamps ? ' (천장 조명이 켜져요)' : ''}">${ICON[t]} ${TIMES[t].label}</button>`).join('')}</div>`
}
// 3D·걷기 화면 오른쪽 위 "가구 모양" 칸 (시간대 칸 아래): 간단(모두 상자) · 보통(모델) · 고급(직접 만든 고급 모양). 평면은 늘 상자라 숨긴다
const DETAIL_TIP: Record<Detail, string> = {
  simple: '모든 가구를 상자로 (가볍고 빨라요)',
  normal: '가구를 Kenney 저폴리 모델로 (기본 가구도 비슷한 모델을 입혀요)',
  high: '모서리가 둥글고 나무결·천·도자기 재질이 보이는 고급 모양',
}
export function detailHtml(): string {
  return `<div class="rs-tod rs-detail" id="rs-detail" role="group" aria-label="가구 모양" hidden><span class="rs-detail-lb" aria-hidden="true">가구 모양</span>${DETAILS.map((d) => `<button data-detail="${d}" aria-pressed="${S.detail === d}" title="${DETAIL_TIP[d]}"${DETAIL_READY[d] ? '' : ' disabled'}>${DETAIL_NAME[d]}</button>`).join('')}</div>`
}
/* 위 줄의 "가구 · 벽" 칸: 누르면 아래로 내려와서, 왼쪽에서 다른 일을 하면서도 가구·벽을 바로 놓는다.
   가구가 많아져도 찾기 쉽게: 미리보기 그림, 분류·공간·팩 거르기, ★ 즐겨찾기, 최근 쓴 것, 이름·영어·찾기 말 찾기 */
const QCATS: Category[] = ['furniture', 'appliance', 'lighting', 'decor', 'architecture']
const PACKS: Pack[] = ['core_free', 'kenney']
const BUILD: [string, string, string][] = [['select', '선택', 'V'], ['wall', '벽 그리기', 'L'], ['room', '방 만들기', 'M'], ['door', '문', 'O'], ['window', '창문', 'N']]
const FAV_KEY = 'archi-build-favs', RECENT_KEY = 'archi-build-recent', RECENT_MAX = 12
const loadList = (k: string): string[] => { try { const v = JSON.parse(localStorage.getItem(k) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && furnitureTypeV2(x)) : [] } catch { return [] } }
const saveList = (k: string, v: string[]) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* 저장 못 해도 이번엔 그대로 */ } }
const favs = new Set(loadList(FAV_KEY))
let recent = loadList(RECENT_KEY)
const F = { cat: '', room: '', pack: '', set: '' as '' | 'fav' | 'recent' }
const chip = (attr: string, val: string, label: string, n: number | null, on: boolean) => `<button data-${attr}="${val}" aria-pressed="${on}">${label}${n === null ? '' : ` <i>${n}</i>`}</button>`
const card = (t: FurnitureTypeV2) => `<div class="rs-qcard" data-card="${t.id}"><button data-add="${t.id}" data-cat="${t.category}" data-name="${t.name}" data-pack="${t.pack}" title="${t.name} 넣기 · ${t.w}×${t.d}×${t.h}cm${t.pack === 'kenney' ? ' · Kenney (CC0)' : ''}"><img data-thumb="${t.id}" alt="" width="64" height="64" /><b>${t.name}</b><span>${t.w}×${t.d}${t.pack === 'kenney' ? ' <em class="rs-kbadge">K</em>' : ''}</span></button><button class="rs-qfav" data-fav="${t.id}" aria-pressed="${favs.has(t.id)}" aria-label="${t.name} 즐겨찾기" title="즐겨찾기">★</button></div>`
export function quickHtml(): string {
  const n = (f: (t: FurnitureTypeV2) => boolean) => CATALOG_V2.filter(f).length
  return `<div class="rs-quickwrap">
  <button class="rs-btn" id="rs-quick-btn" aria-expanded="false" aria-controls="rs-quick" title="가구·벽 칸 열기 (Q)">🛋 가구 · 벽 <span class="rs-caret">▾</span></button>
  <div class="rs-quick" id="rs-quick" role="dialog" aria-label="가구 · 벽 놓기" hidden>
    <div class="rs-quickhead"><b>짓기</b><button class="rs-quickx" data-quick="close" aria-label="닫기" title="닫기 (Q)">✕</button></div>
    <div class="rs-quickbuild">${BUILD.map(([t, nm, k]) => `<button data-tool="${t}" aria-pressed="false">${nm} <kbd>${k}</kbd></button>`).join('')}</div>
    <div class="rs-quickhead"><b>가구 넣기</b><small id="rs-qcount">${CATALOG_V2.length}개</small><small class="rs-qtip">누르면 방에 놓여요 · 칸은 열려 있어요</small></div>
    <input type="search" id="rs-quickq" class="rs-catq" placeholder="찾기: 이름·공간·영어 (예: 침대, 주방 의자, sofa)" aria-label="가구 찾기" />
    <div class="rs-quickcats" role="group" aria-label="보기">${chip('qset', '', '전체', null, true)}${chip('qset', 'fav', '★ 즐겨찾기', favs.size, false)}${chip('qset', 'recent', '🕘 최근 쓴 것', recent.length, false)}</div>
    <div class="rs-quickcats" role="group" aria-label="분류"><span class="rs-qlab">분류</span>${chip('qcat', '', '전체', null, true)}${QCATS.map((c) => chip('qcat', c, CATEGORY_NAME[c], n((t) => t.category === c), false)).join('')}</div>
    <div class="rs-quickcats" role="group" aria-label="공간"><span class="rs-qlab">공간</span>${chip('qroom', '', '전체', null, true)}${ROOM_ORDER.filter((r) => n((t) => t.rooms.includes(r))).map((r) => chip('qroom', r, ROOM_NAME[r], n((t) => t.rooms.includes(r)), false)).join('')}</div>
    <div class="rs-quickcats" role="group" aria-label="팩"><span class="rs-qlab">팩</span>${chip('qpack', '', '전체', null, true)}${PACKS.map((p) => chip('qpack', p, PACK_NAME[p], n((t) => t.pack === p), false)).join('')}</div>
    <div class="rs-quickgrid" id="rs-quickgrid">${CATALOG_V2.map(card).join('')}</div>
    <p class="rs-qempty" id="rs-qempty" hidden>맞는 가구가 없어요. 거르기를 풀거나 다른 말로 찾아 보세요.</p>
    <p class="rs-qcredit">K 표시 가구: <a href="https://kenney.nl/assets/furniture-kit" target="_blank" rel="noopener">Kenney Furniture Kit</a> · CC0 (자유 이용) · 나머지는 아르키 빌드 기본 상자 가구</p>
  </div>
</div>`
}
// 지금 거르기로 보이는 가구 id (최근 쓴 것은 쓴 순서대로)
export function quickVisible(): string[] {
  const q = (document.getElementById('rs-quickq') as HTMLInputElement | null)?.value.trim() ?? ''
  const list = F.set === 'recent' ? recent.map((id) => furnitureTypeV2(id)!).filter(Boolean) : CATALOG_V2
  return list.filter((t) => (!F.cat || t.category === F.cat) && (!F.room || t.rooms.includes(F.room as Room)) && (!F.pack || t.pack === F.pack) && (F.set !== 'fav' || favs.has(t.id)) && (!q || matchType(t, q))).map((t) => t.id)
}
function filterQuick() {
  const grid = document.getElementById('rs-quickgrid')
  if (!grid) return
  const vis = quickVisible(), on = new Set(vis)
  grid.querySelectorAll<HTMLElement>('[data-card]').forEach((c) => { const v = on.has(c.dataset.card!); c.hidden = !v; (c.querySelector('[data-add]') as HTMLElement).hidden = !v })
  if (F.set === 'recent') for (const id of vis) { const c = grid.querySelector(`[data-card="${id}"]`); if (c) grid.appendChild(c) } // 최근 쓴 순서로
  else for (const t of CATALOG_V2) { const c = grid.querySelector(`[data-card="${t.id}"]`); if (c) grid.appendChild(c) }
  const pressed = (attr: string, val: string) => document.querySelectorAll<HTMLElement>(`#rs-quick [data-${attr}]`).forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute(`data-${attr}`) === val)))
  pressed('qcat', F.cat); pressed('qroom', F.room); pressed('qpack', F.pack); pressed('qset', F.set)
  const cnt = document.getElementById('rs-qcount')
  if (cnt) cnt.textContent = vis.length === CATALOG_V2.length ? `${vis.length}개` : `${vis.length} / ${CATALOG_V2.length}개`
  const empty = document.getElementById('rs-qempty')
  if (empty) empty.hidden = vis.length > 0
  const setN = (v: string, n: number) => { const i = document.querySelector(`#rs-quick [data-qset="${v}"] i`); if (i) i.textContent = String(n) }
  setN('fav', favs.size); setN('recent', recent.length)
  watchThumbs(grid)
}
// 가구를 넣으면 최근 쓴 것 맨 앞에 (어느 칸에서 넣었든)
export function noteRecent(id: string) {
  if (!furnitureTypeV2(id)) return
  recent = [id, ...recent.filter((x) => x !== id)].slice(0, RECENT_MAX)
  saveList(RECENT_KEY, recent)
  if (quickOpen()) filterQuick()
}
function toggleFav(id: string) {
  if (favs.has(id)) favs.delete(id); else favs.add(id)
  saveList(FAV_KEY, [...favs])
  document.querySelectorAll<HTMLElement>(`[data-fav="${id}"]`).forEach((b) => b.setAttribute('aria-pressed', String(favs.has(id))))
  filterQuick()
}
export function toggleQuick(open?: boolean) {
  const el = document.getElementById('rs-quick'), btn = document.getElementById('rs-quick-btn')
  if (!el || !btn) return
  const on = open ?? el.hidden
  el.hidden = !on
  btn.setAttribute('aria-expanded', String(on))
  if (on) { keepInView(el); syncHousing(); filterQuick(); document.getElementById('rs-script')?.setAttribute('hidden', ''); document.getElementById('rs-script-btn')?.setAttribute('aria-expanded', 'false') }
}
export const quickOpen = () => !(document.getElementById('rs-quick')?.hidden ?? true)

export function missionHtml(): string { return '<section class="rs-sec rs-mission" id="rs-mission"></section>' }

export function setTod(t: TimeOfDay) {
  if (t === S.tod) return
  S.tod = t
  try { localStorage.setItem(TOD_KEY, t) } catch { /* 저장 못 해도 이번엔 그대로 */ }
  applyTheme()
  rebuild() // 낮으로 돌아오면 켜 둔 조명도 같이 꺼진다
  syncHousing()
  toast(`${TIMES[t].label} 조명이에요.${TIMES[t].lamps ? ' 천장 조명이 켜졌어요.' : ''}`)
}

// 가구 모양 단계 바꾸기 (같은 방에서 바로 비교). 아직 준비 중인 단계는 고를 수 없다
export function setDetail(d: Detail) {
  if (!DETAIL_READY[d] || S.detail === d) return
  S.detail = d
  try { localStorage.setItem(MODELS_KEY, d) } catch { /* 무시 */ }
  document.querySelectorAll<HTMLButtonElement>('[data-detail]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.detail === d)))
  rebuild()
  renderPanels() // 재질 무늬 안내 문구
  toast(d === 'simple' ? '가구를 모두 상자로, 벽·바닥은 색만 보여요. (충돌·도면은 원래 이 상자로 계산해요)' : d === 'high' ? '기본 가구를 고급 모양으로 보여요. 모서리가 둥글고 나무결·천·도자기 재질이 보여요.' : '가구를 모델로, 벽·바닥은 재질 무늬로 보여요. (평면 화면은 그대로예요)')
}

/* 손님 부탁: 진행(걸어 봤는지·찍었는지)은 이 브라우저에만 기억 */
const MKEY = 'archi-build-mission'
type MState = MissionFlags & { open: boolean; cleared: boolean }
const M: MState = (() => {
  const d: MState = { walked: false, shot: false, open: true, cleared: false }
  try { return { ...d, ...JSON.parse(localStorage.getItem(MKEY) ?? '{}') } } catch { return d }
})()
function saveM() { try { localStorage.setItem(MKEY, JSON.stringify(M)) } catch { /* 무시 */ } }
export function markMission(k: 'walked' | 'shot') { if (M[k]) return; M[k] = true; saveM(); syncHousing() }

let memo: unknown[] = []
export function syncHousing() {
  document.querySelectorAll<HTMLButtonElement>('#rs-quick [data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === S.tool)))
  const tod = document.getElementById('rs-tod')
  if (tod) {
    tod.hidden = S.view === 'plan'
    tod.querySelectorAll<HTMLButtonElement>('[data-tod]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tod === S.tod)))
  }
  const det = document.getElementById('rs-detail')
  if (det) det.hidden = S.view === 'plan'
  if (S.view === 'walk' && !M.walked) { M.walked = true; saveM() }
  const el = document.getElementById('rs-mission')
  if (!el) return
  const key = [S.plan, M.walked, M.shot, M.open]
  if (key.every((v, i) => v === memo[i])) return
  memo = key
  const steps = missionSteps(S.plan, M)
  const n = steps.filter((s) => s.done).length, next = steps.find((s) => !s.done)
  const all = n === steps.length
  el.innerHTML = `<h2>손님 부탁 <small class="rs-mfloor">이 층</small> <span class="rs-mprog">${n}/${steps.length}</span><button class="rs-mtoggle" data-mission="toggle" aria-expanded="${M.open}">${M.open ? '접기' : '펴기'}</button></h2>
<div class="rs-mbar" role="progressbar" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="${n}"><span style="width:${(n / steps.length) * 100}%"></span></div>
${M.open ? `<p class="rs-mask"><b>${CLIENT.name}</b> “${CLIENT.ask}”</p>
<ol class="rs-msteps">${steps.map((s) => `<li class="${s.done ? 'done' : s === next ? 'next' : ''}" data-step="${s.id}"><span class="ck">${s.done ? '✓' : ''}</span><div><b>${s.title}</b>${s === next ? `<small>${s.hint}</small>` : ''}</div></li>`).join('')}</ol>
${all ? '<p class="rs-mdone">🎉 부탁 완료! 민지가 아주 좋아해요.</p>' : ''}
<div class="rs-row"><button class="rs-btn" data-mission="fresh" title="이 층을 빈 땅으로 (되돌리기 가능)">빈 땅에서 시작</button><button class="rs-btn" data-mission="reset" title="걷기·사진 체크를 지워요">체크 지우기</button></div>` : ''}`
  if (all && !M.cleared) { M.cleared = true; saveM(); toast('🎉 손님 부탁을 모두 들어줬어요!') }
}

export function initHousing() {
  document.getElementById('rs-quickq')?.addEventListener('input', filterQuick)
  // Esc: 찾는 글자가 있으면 먼저 지우고, 없으면 칸 닫기
  document.getElementById('rs-quick')?.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return
    e.preventDefault()
    const q = document.getElementById('rs-quickq') as HTMLInputElement | null
    if (q && q.value) { q.value = ''; filterQuick(); return }
    if (F.cat || F.room || F.pack || F.set) { F.cat = F.room = F.pack = ''; F.set = ''; filterQuick(); return } // 거르기도 한 번에 푼다
    toggleQuick(false); document.getElementById('rs-quick-btn')?.focus()
  })
  window.addEventListener('archi-save', (e) => { if (/\.(png|jpe?g|svg|zip|glb|obj)$/i.test(String((e as CustomEvent).detail))) markMission('shot') })
  document.addEventListener('click', (e) => {
    const add = (e.target as HTMLElement).closest<HTMLElement>('[data-add]')
    if (add?.dataset.add) noteRecent(add.dataset.add)
    if ((e.target as HTMLElement).closest('[data-quickopen]')) { toggleQuick(true); document.getElementById('rs-quickq')?.focus(); return }
    const q = (e.target as HTMLElement).closest<HTMLElement>('#rs-quick-btn, [data-quick], [data-qcat], [data-qroom], [data-qpack], [data-qset], [data-fav]')
    if (q) {
      if (q.id === 'rs-quick-btn') toggleQuick()
      else if (q.dataset.quick === 'close') toggleQuick(false)
      else if (q.dataset.fav) toggleFav(q.dataset.fav)
      else {
        if (q.dataset.qcat !== undefined) F.cat = q.dataset.qcat
        if (q.dataset.qroom !== undefined) F.room = q.dataset.qroom
        if (q.dataset.qpack !== undefined) F.pack = q.dataset.qpack
        if (q.dataset.qset !== undefined) F.set = q.dataset.qset as typeof F.set
        filterQuick()
      }
      return
    }
    const dt = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-detail]')
    if (dt) { setDetail(dt.dataset.detail as Detail); return }
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-tod], [data-mission]')
    if (!t) return
    if (t.dataset.tod) { setTod(t.dataset.tod as TimeOfDay); return }
    const m = t.dataset.mission
    if (m === 'toggle') { M.open = !M.open; saveM(); syncHousing() }
    else if (m === 'reset') { M.walked = M.shot = M.cleared = false; saveM(); syncHousing() }
    else if (m === 'fresh') {
      if (!confirm('이 층을 빈 땅으로 바꿀까요? 되돌리기로 돌아갈 수 있어요.')) return
      select(null)
      commit({ ...emptyPlan(), name: S.plan.name })
      fit()
      setTool('room')
      toast('빈 땅이에요. 방 도구(M)로 바닥을 두 번 눌러 첫 방을 만들어요.')
    }
  })
}
