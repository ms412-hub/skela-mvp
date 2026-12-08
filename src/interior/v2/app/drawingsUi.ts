// 왼쪽 "도면" 칸: 단면 자르기, 사방 입면도·조감도 내보내기, 전개도(방 고르기), 밑그림 사진
import * as THREE from 'three'
import type { Vec } from '../../Plan.ts'
import { SECTION_LABEL, calibrateUnderlay, roomRectAt, sectionPlane, type SectionMode } from '../drawings.ts'
import { S } from './state.ts'
import { $, toast } from './dom.ts'
import { rebuild, scene } from './scene.ts'
import { viewEl } from './elements.ts'
import { setView, viewBounds } from './view.ts'
import { groundPoint, renderHint, setTool } from './input.ts'
import { openExport } from './exporter.ts'
import { setDrawingFocus } from './drawingExport.ts'
import { applySection, sectionTop } from './section.ts'
import { openUnfold } from './unfold.ts'
import { patchUnderlay, readUnderlayFile, setUnderlay, syncUnderlay, underlay } from './underlay.ts'

/* ───── 화면에서 고르기 (전개도 방 · 밑그림 두 점) ───── */
const hoverMat = new THREE.MeshBasicMaterial({ color: 0x2c6b58, transparent: true, opacity: 0.25, depthTest: false, depthWrite: false })
const hoverMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), hoverMat)
hoverMesh.rotation.x = -Math.PI / 2
hoverMesh.renderOrder = 18
hoverMesh.visible = false
hoverMesh.raycast = () => {}

export function startPick(kind: 'unfold' | 'calib') {
  // 방·점은 평면 화면에서 고른다
  if (S.stack) { S.stack = false; rebuild() }
  if (S.view !== 'plan') setView('plan')
  setTool('select')
  S.pick = kind
  S.calibPts = []
  viewEl.classList.add('rs-picking')
  renderHint()
  toast(kind === 'unfold' ? '펼쳐 볼 방 안을 눌러요. (Esc 취소)' : '사진 위에서 길이를 아는 두 점 중 첫 점을 눌러요. (Esc 취소)')
}
export function cancelPick() {
  S.pick = null
  S.calibPts = []
  hoverMesh.visible = false
  viewEl.classList.remove('rs-picking')
  renderHint()
}
export const pickHint = () => S.pick === 'unfold' ? '전개도: 펼쳐 볼 방 안을 눌러요 · Esc 취소' : S.pick === 'calib' ? (S.calibPts.length ? '두 번째 점을 눌러요 · Esc 취소' : '길이를 아는 두 점 중 첫 점을 눌러요 · Esc 취소') : ''

// input.ts의 클릭에서 먼저 부른다. 처리했으면 true
export function pickClick(e: PointerEvent): boolean {
  if (!S.pick) return false
  const g = groundPoint(e)
  if (!g) return true
  if (S.pick === 'unfold') {
    const room = roomRectAt(S.plan, g)
    if (!room) { toast('방 안(벽으로 둘러싸인 곳)을 눌러주세요.'); return true }
    cancelPick()
    openUnfold(room)
    return true
  }
  S.calibPts.push(g)
  if (S.calibPts.length < 2) { renderHint(); return true }
  const [a, b] = S.calibPts as [Vec, Vec]
  const real = Number(($('rs-ul-real') as HTMLInputElement).value)
  const u = underlay()
  cancelPick()
  if (!u || !(real > 0)) return true
  const next = calibrateUnderlay(u, a, b, real)
  if (next === u) { toast('두 점이 너무 가까워요. 다시 해 주세요.'); return true }
  setUnderlay({ ...u, ...next, x: Math.round(next.x), y: Math.round(next.y), w: Math.round(next.w) })
  syncDrawingsUi()
  toast(`두 점 사이가 ${real}cm가 되게 밑그림 크기를 맞췄어요.`)
  return true
}
function pickMove(e: PointerEvent) {
  if (S.pick !== 'unfold') { hoverMesh.visible = false; return }
  if (!hoverMesh.parent) scene.add(hoverMesh)
  const g = groundPoint(e)
  const r = g && roomRectAt(S.plan, g)
  hoverMesh.visible = !!r
  if (r) { hoverMesh.scale.set(r.x1 - r.x0, r.y1 - r.y0, 1); hoverMesh.position.set((r.x0 + r.x1) / 2, 4, (r.y0 + r.y1) / 2) }
}

/* ───── 칸 값 맞추기 ───── */
export function syncDrawingsUi() {
  const el = document.getElementById('rs-draw')
  if (!el) return
  el.querySelectorAll<HTMLButtonElement>('[data-cut]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cut === S.section.mode)))
  const on = S.section.mode !== 'off'
  $('rs-cutrow').hidden = !on
  if (on) {
    ;($('rs-cut-t') as HTMLInputElement).value = String(Math.round(S.section.t * 100))
    ;($('rs-cut-flip') as HTMLInputElement).checked = S.section.flip
    const pl = sectionPlane(S.section, viewBounds(), sectionTop())
    $('rs-cut-v').textContent = pl ? `${SECTION_LABEL[S.section.mode as 'h']} · ${S.section.mode === 'h' ? '높이' : '위치'} ${Math.round(S.section.mode === 'h' ? pl.at : pl.at - (S.section.mode === 'z' ? viewBounds().y0 : viewBounds().x0))}cm` : ''
  }
  const u = underlay()
  $('rs-ul').hidden = !u
  $('rs-ul-add').textContent = u ? '사진 바꾸기' : '사진 올리기'
  if (u) {
    const set = (id: string, v: number) => { const i = $(id) as HTMLInputElement; if (document.activeElement !== i) i.value = String(v) }
    set('rs-ul-w', Math.round(u.w)); set('rs-ul-x', Math.round(u.x)); set('rs-ul-y', Math.round(u.y)); set('rs-ul-op', Math.round(u.opacity * 100))
    ;($('rs-ul-show') as HTMLInputElement).checked = u.show
  }
}
function setSection(mode: SectionMode) {
  if (mode !== 'off' && S.view !== '3d') setView('3d')
  if (mode !== S.section.mode) S.section = { mode, t: 0.5, flip: false }
  applySection()
  syncDrawingsUi()
  if (mode !== 'off') toast(mode === 'h' ? '가로로 잘라 위를 걷어냈어요. 막대로 높이를 바꿔요.' : '세로로 잘라 한쪽을 걷어냈어요. 막대로 자리를 옮겨요.')
}

export function initDrawings() {
  const el = $('rs-draw')
  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!b) return
    if (b.dataset.cut) { setSection(b.dataset.cut as SectionMode); return }
    if (b.id === 'rs-draw-elev' || b.id === 'rs-draw-plan') { setDrawingFocus(b.id === 'rs-draw-plan' ? 'plan' : 'elev'); openExport('drawing') }
    else if (b.id === 'rs-draw-unfold') startPick('unfold')
    else if (b.id === 'rs-ul-add') ($('rs-ul-file') as HTMLInputElement).click()
    else if (b.id === 'rs-ul-cal') { if (underlay()) startPick('calib') }
    else if (b.id === 'rs-ul-del') { setUnderlay(null); syncDrawingsUi(); toast('밑그림을 지웠어요.') }
  })
  $('rs-ul-file').addEventListener('change', async (e) => {
    const inp = e.target as HTMLInputElement
    const f = inp.files?.[0]
    inp.value = ''
    if (!f) return
    try {
      setUnderlay(await readUnderlayFile(f))
      if (S.view !== 'plan') setView('plan')
      syncDrawingsUi()
      toast('밑그림을 깔았어요. 크기를 맞춘 뒤 벽 그리기(L)로 따라 그려요.')
    } catch (err) { toast((err as Error).message) }
  })
  el.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement
    if (t.id === 'rs-cut-t') { S.section = { ...S.section, t: Number(t.value) / 100 }; applySection(); syncDrawingsUi() }
    else if (t.id === 'rs-ul-op') patchUnderlay({ opacity: Number(t.value) / 100 })
  })
  el.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement
    const v = Number(t.value)
    if (t.id === 'rs-cut-flip') { S.section = { ...S.section, flip: t.checked }; applySection() }
    else if (t.id === 'rs-ul-show') patchUnderlay({ show: t.checked })
    else if (t.id === 'rs-ul-w' && v >= 50) patchUnderlay({ w: v })
    else if (t.id === 'rs-ul-x' && Number.isFinite(v)) patchUnderlay({ x: v })
    else if (t.id === 'rs-ul-y' && Number.isFinite(v)) patchUnderlay({ y: v })
    syncDrawingsUi()
  })
  viewEl.addEventListener('pointermove', pickMove)
  // 방 고르기 중 Esc는 고르기 취소. 단, 창이 열려 있으면 Esc는 창 닫기 먼저
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.pick && !document.querySelector('.rs-modal')) { e.stopImmediatePropagation(); cancelPick() } }, { capture: true })
  syncUnderlay()
  syncDrawingsUi()
}
