// 보기 전환(평면·3D·걷기·카메라), 화면 맞추기, 크기 조절
import * as THREE from 'three'
import { cadExtent } from '../cad.ts'
import * as P from '../../Plan.ts'
import { gableDims } from '../roof.ts'
import { walkStart } from '../../unityExport.ts'
import type { View } from './types.ts'
import { S } from './state.ts'
import { setWallOpacity, setWallTransparent } from './sceneBoxes.ts'
import { EYE, coarse, PILOT_ENABLED } from './config.ts'
import { applyHighlight, applyLightTime, applyTheme, attachGizmo, grid, orbit3d, orbitPlan, ortho, persp, rebuild, renderer, sun } from './scene.ts'
import { cornerEl, crossEl, faceEl, frameEl, fsEl, padEl, targetEl, viewEl } from './elements.ts'
import { commitPilot, updateCamHelpers } from './cameras.ts'
import { leaveImmersive } from './walk.ts'
import { setTool } from './input.ts'
import { renderPanels } from './panels.ts'
import { applySection } from './section.ts'
import { syncUnderlay } from './underlay.ts'
import { closeFurnMenu } from './furnMenu.ts'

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
    // CAD 보기는 바깥 치수·축 번호까지 다 보이게
    const cadB = S.cad && !S.stack ? cadExtent(S.plan) : null
    const k = cadB ? 0.53 : 0.6
    const bb = cadB ?? b
    // 왼쪽 위 도구 칸에 가리지 않게 (넓은 화면에서만) 그만큼 비워 둔다
    // 오른쪽 위 CAD 보기·도면 도구 칸에도 가리지 않게 위쪽도 비운다
    const side = cadB && w > 700 ? 130 : 0, topPad = cadB && w > 700 ? 80 : 0
    const halfH = Math.max(((bb.y1 - bb.y0) * k) / ((h - topPad) / h), ((bb.x1 - bb.x0) * k) / ((w - side) / h), 200)
    const cmPx = (2 * halfH) / h
    const cx = (bb.x0 + bb.x1) / 2 - (side / 2) * cmPx, cz = (bb.y0 + bb.y1) / 2 - (topPad / 2) * cmPx
    ortho.top = halfH; ortho.bottom = -halfH; ortho.left = -halfH * (w / h); ortho.right = halfH * (w / h)
    ortho.zoom = 1
    ortho.position.set(cx, 2000, cz); ortho.up.set(0, 0, -1); ortho.lookAt(cx, 0, cz); ortho.updateProjectionMatrix()
    orbitPlan.target.set(cx, 0, cz); orbitPlan.update()
  } else if (S.view === '3d' && S.stack) {
    // 쌓아 보기: 집 전체(모든 층 + 지붕)를 감싸는 공을 화면 시야에 맞춰 넣는다. 작은 집을 여러 층 쌓아도 잘리지 않게
    const kind = S.project.roof?.kind ?? 'none'
    const roofH = kind === 'gable' ? gableDims(b).rise + 20 : kind === 'flat' ? 60 : 0
    const top = S.project.floors.length * S.project.floorGap + roofH
    const r = 0.5 * Math.hypot(b.x1 - b.x0, b.y1 - b.y0, top)
    const vf = THREE.MathUtils.degToRad(persp.fov), hf = 2 * Math.atan(Math.tan(vf / 2) * (w / h))
    const dist = (r / Math.sin(Math.min(vf, hf) / 2)) * 1.02
    const dir = new THREE.Vector3(0.15, 0.95, 1.05).normalize()
    orbit3d.target.set(cx, top / 2, cz)
    persp.position.copy(orbit3d.target).addScaledVector(dir, dist)
    orbit3d.update()
  } else if (S.view === '3d') {
    const lift = S.stack ? S.project.floors.length * S.project.floorGap * 0.5 : 0
    persp.position.set(cx + size * 0.15, size * 0.95 + lift, cz + size * 1.05)
    orbit3d.target.set(cx, 60 + lift * 0.6, cz)
    orbit3d.update()
  }
}

export function setView(v: View) {
  closeFurnMenu()
  if (v === S.view) return
  const wasWalk = S.view === 'walk'
  if (v !== 'cam') { commitPilot(); S.camView = null; S.pilot = null }
  S.view = v
  applyTheme()
  applyLightTime()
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
  // CAD 보기·전체 보기는 평면·3D에서만 뜻이 있다. 걷기·카메라에서는 눌러도 아무 일이 없고, 걷기에선 전체화면 버튼에 가려져서 숨긴다
  cornerEl.hidden = v === 'walk' || v === 'cam'
  targetEl.hidden = true
  if (v !== 'walk') { leaveImmersive(); faceEl.hidden = true }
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
    for (const f of S.wallFades) { setWallOpacity(f.mesh, 1); f.mesh.visible = true }
  } else if (v !== 'cam') fit()
  if (wasWalk && v !== 'walk') rebuild() // 걷기용 장면을 편집용으로 되돌린다
  // 걷기에서는 벽이 늘 불투명이라 투명 처리(정렬·혼합)를 꺼서 가볍게 한다. 다른 보기(벽이 흐려짐)에서는 다시 켠다
  setWallBlend(v !== 'walk')
  applyHighlight() // 카메라 보기는 장면을 다시 만들지 않으니 여기서 강조를 켜고 끈다
  attachGizmo()
  updateCamHelpers()
  applySection()
  syncUnderlay()
  renderPanels()
}
export function setWallBlend(on: boolean) {
  for (const f of S.wallFades) setWallTransparent(f.mesh, on)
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

