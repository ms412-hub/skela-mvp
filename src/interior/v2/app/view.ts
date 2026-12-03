// 보기 전환(평면·3D·걷기·카메라), 화면 맞추기, 크기 조절
import * as THREE from 'three'
import * as P from '../../Plan.ts'
import { walkStart } from '../../unityExport.ts'
import type { View } from './types.ts'
import { S } from './state.ts'
import { EYE, coarse, PILOT_ENABLED } from './config.ts'
import { attachGizmo, grid, orbit3d, orbitPlan, ortho, persp, rebuild, renderer, sun } from './scene.ts'
import { crossEl, frameEl, fsEl, padEl, targetEl, viewEl } from './elements.ts'
import { commitPilot, updateCamHelpers } from './cameras.ts'
import { leaveImmersive } from './walk.ts'
import { setTool } from './input.ts'
import { renderPanels } from './panels.ts'

/* ───── 편집 카메라와 보기 ───── */
export const activeOrbit = () => (S.view === 'plan' ? orbitPlan : orbit3d)
export function resize() {
  const w = viewEl.clientWidth, h = viewEl.clientHeight
  if (!w || !h) return
  renderer.setSize(w, h, false)
  persp.aspect = w / h
  persp.updateProjectionMatrix()
  const halfH = (ortho.top - ortho.bottom) / 2 || 400
  ortho.left = -halfH * (w / h); ortho.right = halfH * (w / h)
  ortho.updateProjectionMatrix()
}

export function viewBounds() {
  if (!S.stack) return P.planBounds(S.plan)
  const all = S.project.floors.map((f) => P.planBounds(f.plan))
  return { x0: Math.min(...all.map((b) => b.x0)), y0: Math.min(...all.map((b) => b.y0)), x1: Math.max(...all.map((b) => b.x1)), y1: Math.max(...all.map((b) => b.y1)) }
}
export function fit() {
  const b = viewBounds()
  const cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2
  const size = Math.max(b.x1 - b.x0, b.y1 - b.y0, 300)
  const w = viewEl.clientWidth || 800, h = viewEl.clientHeight || 600
  if (S.view === 'plan') {
    const halfH = Math.max((b.y1 - b.y0) * 0.6, ((b.x1 - b.x0) * 0.6) / (w / h), 200)
    ortho.top = halfH; ortho.bottom = -halfH; ortho.left = -halfH * (w / h); ortho.right = halfH * (w / h)
    ortho.zoom = 1
    ortho.position.set(cx, 2000, cz); ortho.up.set(0, 0, -1); ortho.lookAt(cx, 0, cz); ortho.updateProjectionMatrix()
    orbitPlan.target.set(cx, 0, cz); orbitPlan.update()
  } else if (S.view === '3d') {
    const lift = S.stack ? S.project.floors.length * S.project.floorGap * 0.5 : 0
    persp.position.set(cx + size * 0.15, size * 0.95 + lift, cz + size * 1.05)
    orbit3d.target.set(cx, 60 + lift * 0.6, cz)
    orbit3d.update()
  }
}

export function setView(v: View) {
  if (v === S.view) return
  const wasWalk = S.view === 'walk'
  if (v !== 'cam') { commitPilot(); S.camView = null; S.pilot = null }
  S.view = v
  orbit3d.enabled = v === '3d'
  orbitPlan.enabled = v === 'plan'
  S.camera = v === 'plan' ? ortho : persp
  grid.visible = v !== 'walk' && v !== 'cam'
  sun.castShadow = v !== 'plan'
  // 걷기: 장면이 거의 안 움직이니 그림자를 매 프레임 다시 그리지 않는다(그림자 패스가 한 프레임 비용의 절반 가까이). 해상도도 조금 낮춰 가볍게
  renderer.shadowMap.autoUpdate = v !== 'walk'
  renderer.shadowMap.needsUpdate = true
  renderer.setPixelRatio(Math.min(devicePixelRatio, v === 'walk' ? 1.5 : 2))
  resize()
  padEl.hidden = v !== 'walk' && !(v === 'cam' && PILOT_ENABLED)
  crossEl.hidden = v !== 'walk' || coarse
  fsEl.hidden = v !== 'walk' || coarse
  targetEl.hidden = true
  if (v !== 'walk') leaveImmersive()
  frameEl.hidden = v !== 'cam'
  if (v === 'walk') {
    S.stack = false
    rebuild() // 걷기용 장면: 층 사이 틈 메우기, 다른 층(1층 밖에서 보임), 땅
    if (S.tool !== 'select') setTool('select')
    const start = walkStart(S.plan)
    persp.position.set(start.x, EYE, start.y)
    S.floorH = 0
    S.yaw = Math.atan2(-(start.lookX - start.x), -(start.lookY - start.y))
    S.pitch = -0.08
    applyLook()
    for (const f of S.wallFades) { (f.mesh.material as THREE.MeshStandardMaterial).opacity = 1; f.mesh.visible = true }
  } else if (v !== 'cam') fit()
  if (wasWalk && v !== 'walk') rebuild() // 걷기용 장면을 편집용으로 되돌린다
  // 걷기에서는 벽이 늘 불투명이라 투명 처리(정렬·혼합)를 꺼서 가볍게 한다. 다른 보기(벽이 흐려짐)에서는 다시 켠다
  setWallBlend(v !== 'walk')
  attachGizmo()
  updateCamHelpers()
  renderPanels()
}
export function setWallBlend(on: boolean) {
  for (const f of S.wallFades) {
    const m = f.mesh.material as THREE.MeshStandardMaterial
    if (m.transparent === on) continue
    m.transparent = on; m.depthWrite = true; m.needsUpdate = true
  }
}
export function applyLook() { persp.rotation.set(S.pitch, S.yaw, 0, 'YXZ') }
export function blocked(x: number, z: number): boolean {
  for (const w of S.wallSolids) {
    const dx = x - w.cx, dz = z - w.cz
    const lx = w.c * dx + w.s * dz, lz = -w.s * dx + w.c * dz
    if (Math.abs(lx) < w.hw + 22 && Math.abs(lz) < w.hd + 22) return true
  }
  return false
}

// 이벤트 연결 같은 시작 작업: main.ts가 원래 순서대로 부른다
export function initView() {
  new ResizeObserver(resize).observe(viewEl)
}

