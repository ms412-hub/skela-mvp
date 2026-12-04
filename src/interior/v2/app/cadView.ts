// CAD 보기와 도면 그리기 도구
//  - CAD 보기: 평면 화면 뒤에 CAD 도면(SVG)을 깔고 3D 장면은 그리지 않는다(눌러 고르기·끌기는 그대로 3D로).
//  - 도면 그리기: 치수(D) · 글씨(T) · 선(K). 그린 것은 층 평면에 저장되고 되돌리기가 된다.
//  - 벽·선·치수를 그리는 중에 숫자를 치고 Enter → 그 길이로 (CAD처럼)
import * as THREE from 'three'
import * as P from '../../Plan.ts'
import { annoSvg, CAD_PAL, cadBody, cadDefs, cadScale, dimGeom, dimOffsetFor, hitAnno, pointAtLength, wallCorners, type CadTheme } from '../cad.ts'
import { S, CAD_KEY } from './state.ts'
import { cssVar, toast } from './dom.ts'
import { viewEl, measureEl } from './elements.ts'
import { furnGroups, ortho } from './scene.ts'
import { commit, select } from './store.ts'
import { fit, setView } from './view.ts'
import { editable, groundPoint, renderHint, wallTo } from './input.ts'
import { GRID } from './config.ts'

const NS = 'http://www.w3.org/2000/svg'
const mk = (cls: string) => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', cls); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('aria-hidden', 'true'); return s }
export const cadBase = mk('rs-cad') // 3D 캔버스 뒤 (CAD 보기)
export const cadTop = mk('rs-cadtop') // 3D 캔버스 위 (그린 표시 · 그리는 중 미리보기), 마우스는 통과
const topAnnos = document.createElementNS(NS, 'g')
const topDraft = document.createElementNS(NS, 'g')
cadTop.append(topAnnos, topDraft)

export const cadActive = () => S.cad && S.view === 'plan'
export const isAnnoTool = (t: string) => t === 'dim' || t === 'text' || t === 'line'
const uiTheme = (): CadTheme => {
  const c = new THREE.Color(cssVar('--viewport'))
  return c.r * 0.3 + c.g * 0.59 + c.b * 0.11 < 0.5 ? 'dark' : 'print'
}

/* ───── 그리기 ───── */
let last = { plan: null as P.Plan | null, sel: '', cad: false, theme: '' }
export function syncCad(force = false) {
  const plan = S.view === 'plan'
  const on = cadActive()
  cadBase.style.display = on ? '' : 'none'
  cadTop.style.display = plan ? '' : 'none'
  viewEl.classList.toggle('rs-cadmode', on)
  const dt = document.getElementById('rs-drawtools')
  if (dt) dt.hidden = !plan || !editable()
  document.querySelectorAll<HTMLButtonElement>('[data-cadtoggle]').forEach((b) => b.setAttribute('aria-pressed', String(S.cad)))
  if (!plan) return
  const sel = S.sel ? `${S.sel.kind}:${S.sel.id}` : ''
  const theme = on ? 'dark' : uiTheme()
  if (!force && last.plan === S.plan && last.sel === sel && last.cad === on && last.theme === theme) return
  last = { plan: S.plan, sel, cad: on, theme }
  if (on) {
    cadBase.innerHTML = cadDefs('dark') + cadBody(S.plan, { theme: 'dark', sel: S.sel })
    topAnnos.innerHTML = ''
  } else {
    // 일반 평면: 3D 위에 그린 표시만
    topAnnos.innerHTML = `<g font-family="Pretendard, 'Noto Sans KR', sans-serif">${(S.plan.annos ?? []).map((a) => annoSvg(a, CAD_PAL[theme], cadScale(S.plan), S.sel?.kind === 'anno' && S.sel.id === a.id)).join('')}</g>`
  }
  drawDraft()
}
export function setCad(on: boolean) {
  S.cad = on
  try { localStorage.setItem(CAD_KEY, on ? 'on' : 'off') } catch { /* 저장 못 해도 보기는 바뀐다 */ }
  if (on && S.view !== 'plan') setView('plan')
  syncCad(true)
  if (S.view === 'plan') fit()
  toast(on ? 'CAD 보기: 어두운 바탕에 치수·축선·방 이름이 보여요. 다시 누르면 원래 평면.' : '원래 평면 보기로 돌아왔어요.')
}

// 매 장면마다: SVG를 평면 카메라에 맞추고, 끄는 중인 가구를 따라 움직인다
let lastVB = ''
export function cadFrame() {
  if (S.view !== 'plan') return
  const z = ortho.zoom || 1
  const x0 = ortho.position.x + ortho.left / z, y0 = ortho.position.z - ortho.top / z
  const vb = `${x0.toFixed(2)} ${y0.toFixed(2)} ${((ortho.right - ortho.left) / z).toFixed(2)} ${((ortho.top - ortho.bottom) / z).toFixed(2)}`
  if (vb !== lastVB) { lastVB = vb; cadBase.setAttribute('viewBox', vb); cadTop.setAttribute('viewBox', vb) }
  if (!cadActive()) return
  const id = S.drag?.id ?? (S.sel?.kind === 'furniture' ? S.sel.id : null)
  const g = id ? furnGroups.get(id) : undefined
  if (!g || !id) return
  const el = cadBase.querySelector(`g[data-id="${CSS.escape(id)}"]`)
  const tf = `translate(${g.position.x.toFixed(1)} ${g.position.z.toFixed(1)}) rotate(${(-THREE.MathUtils.radToDeg(g.rotation.y)).toFixed(1)})`
  if (el && el.getAttribute('transform') !== tf) el.setAttribute('transform', tf)
}

/* ───── 도구 ───── */
type Draft = { kind: 'dim' | 'line'; a: P.Vec; b: P.Vec | null; cur: P.Vec | null } | null
let draft: Draft = null
export const cmPerPx = () => (ortho.right - ortho.left) / (ortho.zoom || 1) / Math.max(1, viewEl.clientWidth)

// 맞추기: 벽 끝·모서리(화면 12px 안) → 아니면 격자. from이 있으면 가로·세로에 가까울 때 딱 맞춘다
export function annoSnap(g: P.Vec, from: P.Vec | null): P.Vec {
  const tol = 12 * cmPerPx()
  let best: P.Vec | null = null, bd = tol
  const pts: P.Vec[] = []
  for (const w of S.plan.walls) pts.push(w.a, w.b, ...wallCorners(w))
  for (const a of S.plan.annos ?? []) if (a.kind !== 'text') pts.push(a.a, a.b)
  for (const q of pts) { const d = P.dist(q, g); if (d < bd) { bd = d; best = q } }
  if (best) return { x: Math.round(best.x * 10) / 10, y: Math.round(best.y * 10) / 10 }
  let s = P.snapVec(g, GRID / 2)
  if (from) {
    const dx = s.x - from.x, dy = s.y - from.y
    if (Math.abs(dy) < Math.abs(dx) * 0.14) s = { x: s.x, y: from.y }
    else if (Math.abs(dx) < Math.abs(dy) * 0.14) s = { x: from.x, y: s.y }
  }
  return s
}

export function cancelDraft() { draft = null; S.typed = ''; closeTextBox(); drawDraft(); measureEl.hidden = true }
// 숫자로 길이를 칠 수 있는 시작점 (선: 첫 점 / 치수: 첫 점만 찍었을 때)
export const draftStart = (): P.Vec | null => (draft && !draft.b ? draft.a : null)
export const hasDraft = () => !!draft

function drawDraft() {
  if (!draft || !draft.cur) { topDraft.innerHTML = ''; return }
  const pal = CAD_PAL[cadActive() ? 'dark' : uiTheme()]
  const k = cadScale(S.plan)
  let svg = ''
  if (draft.kind === 'line') svg = annoSvg({ id: '_', kind: 'line', a: draft.a, b: draft.cur }, pal, k, true)
  else if (!draft.b) svg = annoSvg({ id: '_', kind: 'dim', a: draft.a, b: draft.cur, off: 0 }, pal, k, true)
  else svg = annoSvg({ id: '_', kind: 'dim', a: draft.a, b: draft.b, off: dimOffsetFor(draft.a, draft.b, draft.cur) }, pal, k, true)
  topDraft.innerHTML = `<g font-family="Pretendard, 'Noto Sans KR', sans-serif">${svg}<circle cx="${draft.cur.x}" cy="${draft.cur.y}" r="${(4 * cmPerPx()).toFixed(2)}" fill="${pal.sel}"/></g>`
}
function showMeasure(e: PointerEvent | null, text: string) {
  measureEl.textContent = text
  measureEl.hidden = false
  if (e) {
    const r = viewEl.getBoundingClientRect()
    measureEl.style.left = `${e.clientX - r.left}px`
    measureEl.style.top = `${e.clientY - r.top}px`
  }
}

// 그리기 도구로 누름. 처리했으면 true
export function annoClick(e: PointerEvent): boolean {
  if (!isAnnoTool(S.tool) || !editable() || S.view !== 'plan') return false
  const g0 = groundPoint(e)
  if (!g0) return true
  if (S.tool === 'text') { openTextBox(e, P.snapVec(g0, GRID / 2)); return true }
  annoPoint(annoSnap(g0, draft && !draft.b ? draft.a : null), e)
  return true
}
// 점 하나 찍기 (마우스 또는 숫자 길이)
export function annoPoint(p: P.Vec, e: PointerEvent | null = null) {
  const kind = S.tool as 'dim' | 'line'
  S.typed = ''
  if (!draft) { draft = { kind, a: p, b: null, cur: p }; drawDraft(); renderHint(); return }
  if (kind === 'line') {
    if (P.dist(draft.a, p) < 2) { cancelDraft(); renderHint(); return }
    commit(P.addAnno(S.plan, { kind: 'line', a: draft.a, b: p }))
    draft = { kind, a: p, b: null, cur: p } // 이어서 그리기 (Esc로 끝)
  } else if (!draft.b) {
    if (P.dist(draft.a, p) < 2) return
    draft = { ...draft, b: p, cur: p }
    if (e) showMeasure(e, '옆으로 옮겨 띄울 자리를 눌러요')
  } else {
    commit(P.addAnno(S.plan, { kind: 'dim', a: draft.a, b: draft.b, off: dimOffsetFor(draft.a, draft.b, draft.cur ?? p) }))
    draft = null
    measureEl.hidden = true
  }
  drawDraft(); renderHint()
}
export function annoMove(e: PointerEvent): boolean {
  if (!isAnnoTool(S.tool) || S.view !== 'plan' || !editable()) return false
  if (S.tool === 'text') return true
  const g0 = groundPoint(e)
  if (!g0) return true
  if (!draft) { S.lastG = annoSnap(g0, null); return true }
  const cur = draft.b ? g0 : annoSnap(g0, draft.a)
  draft.cur = cur
  S.lastG = cur
  drawDraft()
  if (draft.b) showMeasure(e, `${(Math.abs(dimOffsetFor(draft.a, draft.b, cur)) / 100).toFixed(2)} m 띄움`)
  else showMeasure(e, S.typed ? `길이 ${S.typed} cm ↵` : `${Math.round(P.dist(draft.a, cur))} cm · 숫자+Enter로 길이`)
  return true
}

/* 숫자로 길이: 벽(시작점 찍은 뒤)·선·치수(첫 점 찍은 뒤) */
export function typedKey(e: KeyboardEvent): boolean {
  if (!editable() || S.view !== 'plan' && S.tool !== 'wall') return false
  const start = S.tool === 'wall' ? S.wallStart : isAnnoTool(S.tool) ? draftStart() : null
  if (!start) { S.typed = ''; return false }
  const k = e.key
  if (/^[0-9]$/.test(k) || (k === '.' && !S.typed.includes('.'))) { S.typed = (S.typed + k).slice(0, 7) }
  else if (k === 'Backspace' && S.typed) S.typed = S.typed.slice(0, -1)
  else if (k === 'Enter' && S.typed) {
    const len = Number(S.typed)
    S.typed = ''
    e.preventDefault()
    if (!(len > 0)) return true
    const toward = S.lastG && P.dist(S.lastG, start) > 0.5 ? S.lastG : { x: start.x + 1, y: start.y }
    const p = pointAtLength(start, toward, len)
    if (S.tool === 'wall') wallTo(p)
    else annoPoint(p)
    measureEl.hidden = true
    return true
  } else return false
  e.preventDefault()
  showMeasure(null, S.typed ? `길이 ${S.typed} cm · Enter` : '길이를 숫자로')
  return true
}

/* 글씨 넣기: 누른 자리에 입력 칸 */
let textBox: HTMLInputElement | null = null
function closeTextBox() { textBox?.remove(); textBox = null }
function openTextBox(e: PointerEvent, at: P.Vec) {
  closeTextBox()
  const r = viewEl.getBoundingClientRect()
  const inp = document.createElement('input')
  inp.className = 'rs-annotext'
  inp.placeholder = '글씨 입력 → Enter'
  inp.maxLength = 60
  inp.style.left = `${e.clientX - r.left}px`
  inp.style.top = `${e.clientY - r.top}px`
  let done = false
  const finish = (ok: boolean) => {
    if (done) return
    done = true
    const t = inp.value.trim()
    closeTextBox()
    if (ok && t) commit(P.addAnno(S.plan, { kind: 'text', at, text: t, size: Math.round(24 * cadScale(S.plan)) }))
  }
  inp.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') finish(true); if (ev.key === 'Escape') finish(false) })
  inp.addEventListener('blur', () => finish(true))
  viewEl.append(inp)
  textBox = inp
  setTimeout(() => inp.focus(), 0)
}

// 고르기 도구: 그린 표시를 먼저 찾는다 (평면 화면)
export function pickAnno(e: PointerEvent): boolean {
  if (S.view !== 'plan' || S.tool !== 'select' || !editable() || !S.plan.annos?.length) return false
  const g = groundPoint(e)
  if (!g) return false
  const id = hitAnno(S.plan, g, 8 * cmPerPx())
  if (!id) return false
  select({ kind: 'anno', id })
  return true
}

export function annoHint(): string | null {
  if (S.tool === 'text') return '글씨를 넣을 자리를 눌러요. 쓰고 Enter.'
  if (S.tool === 'line') return draft ? '다음 점을 눌러요. 숫자를 치고 Enter면 그 길이로. Esc로 끝내요.' : '선 시작점을 눌러요. 벽 끝·모서리에 붙어요.'
  if (S.tool === 'dim') return !draft ? '잴 곳의 첫 점을 눌러요. 벽 끝·모서리에 붙어요.' : !draft.b ? '둘째 점을 눌러요. 숫자+Enter면 그 길이로.' : '치수선을 띄울 자리를 눌러요.'
  return null
}

export function annoLabel(a: P.Anno) {
  if (a.kind === 'dim') return `치수 ${Math.round(dimGeom(a.a, a.b, 0).len)} cm`
  if (a.kind === 'line') return `선 ${Math.round(P.dist(a.a, a.b))} cm`
  return `글씨 "${a.text}"`
}

export function initCad() {
  viewEl.prepend(cadBase)
  viewEl.querySelector('canvas')?.after(cadTop)
  document.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-cadtoggle]')
    if (b) setCad(!S.cad)
  })
  syncCad(true)
}
