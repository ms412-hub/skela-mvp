// 하우징 시험판 화면: 시간대 조명 버튼, 손님 부탁 미션 패널
import { emptyPlan } from '../../Plan.ts'
import { CLIENT, TIMES, TIME_ORDER, missionSteps, type MissionFlags, type TimeOfDay } from '../housing.ts'
import { S, TOD_KEY } from './state.ts'
import { applyTheme, rebuild } from './scene.ts'
import { commit, select } from './store.ts'
import { toast } from './dom.ts'
import { fit } from './view.ts'
import { setTool } from './input.ts'
import { CATALOG_V2, CATEGORY_NAME, type Category } from '../catalog2.ts'

const ICON: Record<TimeOfDay, string> = { morning: '🌅', day: '☀️', evening: '🌇', night: '🌙' }
export function todHtml(): string {
  return `<div class="rs-tod" id="rs-tod" role="group" aria-label="시간대 조명" hidden>${TIME_ORDER.map((t) => `<button data-tod="${t}" aria-pressed="false" title="${TIMES[t].label} 조명${TIMES[t].lamps ? ' (천장 조명이 켜져요)' : ''}">${ICON[t]} ${TIMES[t].label}</button>`).join('')}</div>`
}
/* 위 줄의 "가구 · 벽" 칸: 누르면 아래로 내려와서, 왼쪽에서 다른 일을 하면서도 가구·벽을 바로 놓는다 */
const QCATS: Category[] = ['furniture', 'appliance', 'lighting', 'decor', 'architecture']
const BUILD: [string, string, string][] = [['select', '선택', 'V'], ['wall', '벽 그리기', 'L'], ['room', '방 만들기', 'M'], ['door', '문', 'O'], ['window', '창문', 'N']]
export function quickHtml(): string {
  return `<div class="rs-quickwrap">
  <button class="rs-btn" id="rs-quick-btn" aria-expanded="false" aria-controls="rs-quick" title="가구·벽 칸 열기 (Q)">🛋 가구 · 벽 <span class="rs-caret">▾</span></button>
  <div class="rs-quick" id="rs-quick" role="dialog" aria-label="가구 · 벽 놓기" hidden>
    <div class="rs-quickhead"><b>짓기</b><button class="rs-quickx" data-quick="close" aria-label="닫기" title="닫기 (Q)">✕</button></div>
    <div class="rs-quickbuild">${BUILD.map(([t, n, k]) => `<button data-tool="${t}" aria-pressed="false">${n} <kbd>${k}</kbd></button>`).join('')}</div>
    <div class="rs-quickhead"><b>가구 넣기</b><small>누르면 방에 놓여요 · 칸은 열려 있어요</small></div>
    <input type="search" id="rs-quickq" class="rs-catq" placeholder="가구 찾기 (예: 침대)" aria-label="가구 찾기" />
    <div class="rs-quickcats" role="group" aria-label="분류"><button data-qcat="" aria-pressed="true">전체</button>${QCATS.map((c) => `<button data-qcat="${c}" aria-pressed="false">${CATEGORY_NAME[c]}</button>`).join('')}</div>
    <div class="rs-quickgrid">${CATALOG_V2.map((t) => `<button data-add="${t.id}" data-cat="${t.category}" data-name="${t.name}" title="${t.name} 넣기"><b>${t.name}</b><span>${t.w}×${t.d}</span></button>`).join('')}</div>
  </div>
</div>`
}
let qcat = ''
function filterQuick() {
  const q = (document.getElementById('rs-quickq') as HTMLInputElement | null)?.value.trim() ?? ''
  document.querySelectorAll<HTMLElement>('#rs-quick [data-add]').forEach((b) => { b.hidden = !!(qcat && b.dataset.cat !== qcat) || !!(q && !(b.dataset.name ?? '').includes(q)) })
  document.querySelectorAll<HTMLElement>('#rs-quick [data-qcat]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.qcat === qcat)))
}
export function toggleQuick(open?: boolean) {
  const el = document.getElementById('rs-quick'), btn = document.getElementById('rs-quick-btn')
  if (!el || !btn) return
  const on = open ?? el.hidden
  el.hidden = !on
  btn.setAttribute('aria-expanded', String(on))
  if (on) syncHousing()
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
    toggleQuick(false); document.getElementById('rs-quick-btn')?.focus()
  })
  window.addEventListener('archi-save', (e) => { if (/\.(png|jpe?g|svg|zip|glb|obj)$/i.test(String((e as CustomEvent).detail))) markMission('shot') })
  document.addEventListener('click', (e) => {
    const q = (e.target as HTMLElement).closest<HTMLElement>('#rs-quick-btn, [data-quick], [data-qcat]')
    if (q) {
      if (q.id === 'rs-quick-btn') toggleQuick()
      else if (q.dataset.quick === 'close') toggleQuick(false)
      else { qcat = q.dataset.qcat ?? ''; filterQuick() }
      return
    }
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
