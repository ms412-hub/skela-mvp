// 걷기: 이동, 마우스 시점, 전체화면, 가구 상호작용, 계단, 자동문
import * as THREE from 'three'
import type { Plan } from '../../Plan.ts'
import * as P from '../../Plan.ts'
import { walkStart } from '../../unityExport.ts'
import { CATALOG_V2, furnitureTypeV2 } from '../catalog2.ts'
import { arrivalYaw } from '../arrival.ts'
import type { Ref } from './types.ts'
import { S } from './state.ts'
import { EYE, OUT_LIMIT, WALK_SPEED, coarse } from './config.ts'
import { toast } from './dom.ts'
import { applyLook, blocked } from './view.ts'
import { DOOR_OPEN_ANGLE, DOOR_OPEN_DIST, furnGroups, isLamp, persp, renderer, world, otherFloors } from './scene.ts'
import { faceEl, fadeEl, fsEl, padEl, targetEl, viewEl } from './elements.ts'
import { act } from './actions.ts'
import { switchFloor } from './store.ts'
import { renderHint } from './input.ts'
import { isOutside } from '../house.ts'
import { furnitureBlocks } from '../placement.ts'

/* ───── 걷기 ───── */
export const keys = new Set<string>(), padHeld = new Set<string>()
// 1층에서 집 밖에 나가면 다른 층들을 보여 준다(밖에서 집 전체가 보이게). 몇 프레임마다 한 번만 판정
// 밖 안내는 한 번 본 뒤로 다시 띄우지 않는다(아래 안내줄에 H 키가 늘 적혀 있다)
const OUT_TOLD_KEY = 'skela-room-v2-out-told'
let outTick = 0, wasOut = false, outTold = (() => { try { return localStorage.getItem(OUT_TOLD_KEY) === '1' } catch { return false } })()
// 건물 바깥 테두리에서 얼마나 떨어졌는지(cm, 안쪽이면 0)
export function distFromHouse(x: number, z: number) {
  const b = P.planBounds(S.plan)
  return Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - z, 0, z - b.y1))
}
export function updateOutside() {
  if (++outTick % 6) return
  const p = persp.position
  // 템플릿을 바꿔 집이 작아지면 걷던 자리가 집에서 멀리 떨어질 수 있다 → 현관(계단)으로 되돌린다
  if (distFromHouse(p.x, p.z) > OUT_LIMIT + 300) { placeAtStairs(); toast('건물에서 너무 멀어서 집 안으로 돌아왔어요.'); return }
  const out = !floorAt(-1) && isOutside(S.plan, { x: p.x, y: p.z })
  // 집 밖에서는 "건물 쪽 보기" 버튼을 띄운다(휴대폰은 H 키가 없으니 이 버튼으로)
  if (faceEl.hidden === out) faceEl.hidden = !out
  if (out !== wasOut) {
    wasOut = out
    if (out && !outTold) { outTold = true; try { localStorage.setItem(OUT_TOLD_KEY, '1') } catch { /* 저장 못 해도 이번엔 한 번만 */ } toast(coarse ? '집 밖이에요. 왼쪽 아래 "건물 쪽 보기"를 누르면 건물 쪽으로 돌아봐요.' : '집 밖이에요. H 키(또는 왼쪽 아래 버튼)로 건물 쪽으로 돌아봐요.') }
  }
  // 장면을 다시 만들면 다른 층 묶음도 새로 생기므로 보임 상태를 직접 맞춘다
  if (otherFloors && otherFloors.visible !== out) { otherFloors.visible = out; renderer.shadowMap.needsUpdate = true }
}
// H: 건물 가운데를 바라보게 돈다 (밖에서 방향을 잃었을 때)
export function faceHouse() {
  const b = P.planBounds(S.plan), p = persp.position
  const dx = (b.x0 + b.x1) / 2 - p.x, dz = (b.y0 + b.y1) / 2 - p.z
  if (Math.hypot(dx, dz) < 1) return
  S.yaw = Math.atan2(-dx, -dz); S.pitch = 0.05; applyLook()
}
export function walkStep(dt: number) {
  applyMouseLook(dt)
  let f = 0, s = 0
  // 이동은 W A S D(와 화면 버튼)만. 방향키는 시점: ← → 고개 돌리기, ↑ ↓ 위아래 보기. Q·E도 고개 돌리기
  if (keys.has('w') || padHeld.has('f')) f += 1
  if (keys.has('s') || padHeld.has('b')) f -= 1
  if (keys.has('d') || padHeld.has('r')) s += 1
  if (keys.has('a') || padHeld.has('l')) s -= 1
  if (keys.has('q') || keys.has('arrowleft')) S.yaw += dt * 1.8
  if (keys.has('e') || keys.has('arrowright')) S.yaw -= dt * 1.8
  if (keys.has('arrowup')) S.pitch = Math.min(1.2, S.pitch + dt * 1.2)
  if (keys.has('arrowdown')) S.pitch = Math.max(-1.2, S.pitch - dt * 1.2)
  applyLook()
  if (!f && !s) return
  if (S.seated) standUp()
  // 걷기 속도 초속 2.2m (예전 1.5m는 느렸다). Shift를 누르고 있으면 두 배로 달린다
  const speed = WALK_SPEED * (keys.has('shift') ? 2 : 1) * (S.floorH !== 0 ? 0.55 : 1) * dt, fx = -Math.sin(S.yaw), fz = -Math.cos(S.yaw)
  const dx = (fx * f - fz * s) * speed, dz = (fz * f + fx * s) * speed
  const p = persp.position
  // 벽과 가구를 뚫고 지나가지 않는다 (가구 안에 끼어 있을 때는 빠져나올 수 있다)
  if (!blocked(p.x + dx, p.z) && !furnitureBlocks(S.furnSolids, p.x, p.z, p.x + dx, p.z) && canStep(p.x + dx, p.z)) p.x += dx
  if (!blocked(p.x, p.z + dz) && !furnitureBlocks(S.furnSolids, p.x, p.z, p.x, p.z + dz) && canStep(p.x, p.z + dz)) p.z += dz
}

/* ───── 걷기: 마우스 잠금 · 전체화면 · 가구 상호작용 ───── */
export const mouseLocked = () => document.pointerLockElement === renderer.domElement
export function lockMouse() {
  if (coarse || mouseLocked()) return
  try { const r = (renderer.domElement.requestPointerLock as (o?: { unadjustedMovement?: boolean }) => unknown).call(renderer.domElement, { unadjustedMovement: true }) as unknown; if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(() => { lockPlain() }) } catch { /* 지원하지 않으면 끌기로 둘러본다 */ }
}
// 일부 환경은 가속 없는 원본 마우스 입력(unadjustedMovement)을 지원하지 않는다: 보통 잠금으로 다시 시도
export function lockPlain() {
  try { const r = renderer.domElement.requestPointerLock() as unknown; if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(() => toast('이 화면에서는 마우스 잠금을 쓸 수 없어요. 끌어서 둘러보세요.')) } catch { /* 끌기로 둘러본다 */ }
}
export function toggleFullscreen() {
  if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return }
  // 사용자 동작 안에서 둘 다 요청한다
  try { viewEl.requestFullscreen().catch(() => toast('이 화면에서는 전체화면을 쓸 수 없어요.')) } catch { /* 지원하지 않음 */ }
  lockMouse()
}
export function leaveImmersive() {
  if (mouseLocked()) document.exitPointerLock()
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  if (S.seated) standUp()
}

// 앉기·눕기: 서 있던 자리와 시선을 기억해 두고, 걷는 키를 누르면 그 자리로 일어난다
export const LOOK_SENS = 0.0022, LOOK_TAU = 0.025 // 감도(라디안/픽셀), 부드럽게 따라가는 시간(초)
export function applyMouseLook(dt: number) {
  if (!S.lookDX && !S.lookDY) return
  const k = 1 - Math.exp(-dt / LOOK_TAU)
  const dx = Math.abs(S.lookDX) < 0.05 ? S.lookDX : S.lookDX * k, dy = Math.abs(S.lookDY) < 0.05 ? S.lookDY : S.lookDY * k
  S.lookDX -= dx; S.lookDY -= dy
  S.yaw -= dx * LOOK_SENS
  S.pitch = Math.max(-1.2, Math.min(1.2, S.pitch - dy * LOOK_SENS))
}
export function standUp() {
  if (!S.seated) return
  persp.position.x = S.seated.x; persp.position.z = S.seated.z
  S.yaw = S.seated.yaw; S.pitch = S.seated.pitch; S.seated = null
  applyLook()
}
export const SEAT: Record<string, { top: number; lie?: boolean }> = { chair: { top: 45 }, stool: { top: 72 }, ottoman: { top: 45 }, sofa: { top: 42 }, bed: { top: 52, lie: true } }
// Kenney 가구: 목록의 앉는 높이(seat)를 쓴다. 침대는 눕기
for (const t of CATALOG_V2) if (t.pack === 'kenney' && t.seat) SEAT[t.id] = { top: t.seat, lie: t.src?.startsWith('bed') }
export const aim = new THREE.Raycaster()
export const REACH = 260 // cm
export function aimedFurniture() {
  aim.setFromCamera(new THREE.Vector2(0, 0), persp)
  aim.far = REACH
  const hit = aim.intersectObjects(world.children, true).find((h) => (h.object as THREE.Mesh).isMesh && (h.object.userData.ref as Ref | undefined))
  const ref = hit?.object.userData.ref as Ref | undefined
  if (!hit || ref?.kind !== 'furniture') return null
  const f = S.plan.furniture.find((q) => q.id === ref.id)
  const g = furnGroups.get(ref.id)
  return f && g ? { f, g } : null
}
export function setEmissive(g: THREE.Object3D, match: (m: THREE.MeshStandardMaterial) => boolean, hex: number, on: boolean, power: number) {
  g.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
    if (!m || !(o as THREE.Mesh).isMesh || !match(m)) return
    m.emissive.setHex(on ? hex : 0x000000); m.emissiveIntensity = on ? power : 0
  })
}
export type Action = { label: string; run: () => void }
export function actionFor(f: Plan['furniture'][number], g: THREE.Group): Action | null {
  if (isLamp(f.type)) {
    const on = !!g.userData.on
    return { label: on ? '조명 끄기' : '조명 켜기', run: () => {
      const next = !on
      g.userData.on = next
      setEmissive(g, () => true, 0xffd08a, next, 0.45)
      let light = g.userData.light as THREE.PointLight | undefined
      if (!light) { light = new THREE.PointLight(0xffd9a0, 0, 700, 0); light.position.set(0, f.type === 'pendant' ? 150 : f.h * 0.8, 0); g.add(light); g.userData.light = light }
      light.intensity = next ? 1.1 : 0
    } }
  }
  if (f.type === 'tv') {
    const on = !!g.userData.on
    return { label: on ? 'TV 끄기' : 'TV 켜기', run: () => {
      const next = !on
      g.userData.on = next
      setEmissive(g, (m) => m.color.getHexString() === "1d1f22", 0x5a8fc8, next, 0.35)
    } }
  }
  const seat = SEAT[f.type]
  if (seat) {
    if (S.seated) return { label: '일어나기', run: standUp }
    return { label: seat.lie ? '눕기' : '앉기', run: () => {
      if (S.floorH !== 0) return
      const p = persp.position, a = THREE.MathUtils.degToRad(f.rot), c = Math.cos(a), s = Math.sin(a)
      const dx = p.x - f.x, dz = p.z - f.y
      let lx = c * dx + s * dz
      const lim = Math.max(0, f.w / 2 - (seat.lie ? 45 : 30))
      lx = Math.max(-lim, Math.min(lim, lx))
      const lz = seat.lie ? -f.d * 0.2 : f.type === 'sofa' || f.type.startsWith('k_lounge') ? 5 : 0
      const top = seat.top * (f.h / (furnitureTypeV2(f.type)?.h ?? f.h))
      S.seated = { x: p.x, z: p.z, yaw: S.yaw, pitch: S.pitch, eye: top + (seat.lie ? 28 : 72) }
      p.x = f.x + c * lx - s * lz; p.z = f.y + s * lx + c * lz
      S.yaw = Math.PI - a; S.pitch = seat.lie ? 1.0 : -0.05
      applyLook()
    } }
  }
  return null
}
export function interact() {
  if (S.view !== 'walk') return
  if (S.seated) { standUp(); return }
  const t = aimedFurniture()
  const act = t && actionFor(t.f, t.g)
  if (act) { act.run(); S.lastAim = '' }
}
export function updateAim() {
  if (S.view !== 'walk' || coarse) return
  if (++S.aimTick % 5) return
  const t = S.seated ? null : aimedFurniture()
  const act = S.seated ? { label: '일어나기', run: standUp } : t && actionFor(t.f, t.g)
  const txt = S.seated ? '[F] 일어나기' : t ? `${furnitureTypeV2(t.f.type)?.name ?? t.f.type}${act ? ` · [F] ${act.label}` : ''}` : ''
  if (txt === S.lastAim) return
  S.lastAim = txt
  targetEl.textContent = txt
  targetEl.hidden = !txt
}

// 계단: 오르는 계단(stairs)에 서면 오른 만큼 눈높이가 오르고, 옆의 내려가는 계단(stairsdown)에서는 내려간다.
// 약 5단(95cm)을 오르내리면 화면이 어두워지며 다음 층으로 간다. 계단은 층마다 같은 자리라 끝까지 가면
// 머리가 벽 위로 나오거나 바닥 밑으로 들어가므로 중간에서 넘어간다.
//  - 올라가면: 위층 "내려가는 계단" 앞에 그 계단을 등지고 선다 (방금 그 계단으로 올라온 것처럼)
//  - 내려가면: 아래층 "오르는 계단" 앞에 그 계단을 등지고 선다 (방금 그 계단으로 내려온 것처럼)
export const STAIR_SWITCH = 95
export const stairOf = (pl: typeof S.plan, type = 'stairs') => pl.furniture.find((f) => f.type === type)
export function groundAt(x: number, z: number): number {
  for (const f of S.plan.furniture) {
    if (f.type !== 'stairs' && f.type !== 'stairsdown') continue
    const a = THREE.MathUtils.degToRad(f.rot), c = Math.cos(a), sn = Math.sin(a), dx = x - f.x, dy = z - f.y
    const lx = c * dx + sn * dy, lz = -sn * dx + c * dy // 계단 기준: 앞(+z)이 바닥 높이, 뒤(-z)로 갈수록 오르거나 내려간다
    if (Math.abs(lx) < 46 && Math.abs(lz) < 133) return Math.max(0, Math.min(1, (130 - lz) / 260)) * 250 * (f.type === 'stairs' ? 1 : -1)
  }
  return 0
}
export const floorAt = (d: number) => S.project.floors[S.project.floors.findIndex((f) => f.id === S.project.currentFloorId) + d]?.id
// 옆에서 계단 중간으로 올라타거나 구멍으로 떨어지기 막기. 위층·아래층이 없으면 넘어갈 높이 앞에서 멈춘다
export function canStep(x: number, z: number) {
  // 2층 이상에서는 집 밖으로 나갈 수 없다(밖으로 나가는 것은 1층에서만)
  if (floorAt(-1) && isOutside(S.plan, { x, y: z })) return false
  // 1층 밖에서도 건물에서 15m 넘게는 못 간다(멀리 가서 길을 잃지 않게)
  if (distFromHouse(x, z) > OUT_LIMIT) return false
  const g = groundAt(x, z)
  if (Math.abs(g - S.floorH) > 30) return false
  if (g >= STAIR_SWITCH && !floorAt(1)) return false
  if (g <= -STAIR_SWITCH && !floorAt(-1)) return false
  return true
}
// 이 층 계단 바로 앞(70cm)에 계단을 등지고 선다. 그 계단이 없으면 오르는 계단, 그것도 없으면 현관
export function placeAtStairs(type = 'stairs') {
  const f = stairOf(S.plan, type) ?? stairOf(S.plan)
  S.floorH = 0
  if (f) {
    const a = THREE.MathUtils.degToRad(f.rot), c = Math.cos(a), sn = Math.sin(a), lz = 133 + 70
    const x = f.x - sn * lz, z = f.y + c * lz
    if (!blocked(x, z)) { persp.position.set(x, EYE, z); S.yaw = arrivalYaw(S.wallSolids, x, z, Math.atan2(sn, -c)); S.pitch = -0.08; applyLook(); return }
  }
  const start = walkStart(S.plan)
  persp.position.set(start.x, EYE, start.y)
  S.yaw = arrivalYaw(S.wallSolids, start.x, start.y, Math.atan2(-(start.lookX - start.x), -(start.lookY - start.y))); S.pitch = -0.08; applyLook()
}
export function stairStep(dt: number) {
  const p = persp.position
  S.floorH = groundAt(p.x, p.z)
  p.y += ((S.seated ? S.seated.eye : EYE) + S.floorH - p.y) * Math.min(1, dt * 12)
  const up = floorAt(1), down = floorAt(-1)
  if (up && S.floorH >= STAIR_SWITCH) { switchFloor(up); placeAtStairs('stairsdown'); S.arriveFade = 1 }
  else if (down && S.floorH <= -STAIR_SWITCH) { switchFloor(down); placeAtStairs('stairs'); S.arriveFade = 1 }
  S.arriveFade = Math.max(0, S.arriveFade - dt * 2.2)
  const near = (h: number) => Math.max(0, Math.min(1, (h - 35) / (STAIR_SWITCH - 35)))
  const climb = Math.max(up ? near(S.floorH) : 0, down ? near(-S.floorH) : 0)
  fadeEl.style.opacity = String(Math.max(climb, S.arriveFade) * 0.9)
}

// 걷기 모드: 문에서 1.3m 안이면 열고, 멀어지면 닫는다. 내가 있는 반대쪽으로 열린다. 다른 보기에서는 닫혀 있다
export function updateDoors(dt: number): boolean {
  const p = persp.position
  let moved = false
  for (const d of S.doorLeaves) {
    const near = S.view === 'walk' && Math.hypot(p.x - d.cx, p.z - d.cz) < DOOR_OPEN_DIST
    if (near && d.open < 0.02) d.swing = (p.x - d.cx) * d.nx + (p.z - d.cz) * d.nz >= 0 ? 1 : -1 // 열리기 시작할 때 방향을 정한다
    const target = near ? 1 : 0
    const step = S.view === 'walk' ? dt * 2.2 : 1 // 걷기가 아니면 바로 닫는다
    const before = d.open
    d.open += Math.max(-step, Math.min(step, target - d.open))
    if (d.open !== before) moved = true
    const eased = d.open * d.open * (3 - 2 * d.open) // 부드럽게 시작하고 멈춘다
    d.pivot.rotation.y = d.base + d.swing * eased * DOOR_OPEN_ANGLE
  }
  return moved
}

// 이벤트 연결 같은 시작 작업: main.ts가 원래 순서대로 부른다
export function initWalk() {
  faceEl.addEventListener('click', (e) => { e.stopPropagation(); faceHouse() })
  padEl.addEventListener('pointerdown', (e) => {
    const m = (e.target as HTMLElement).closest<HTMLElement>('[data-move]')?.dataset.move
    if (m) { padHeld.add(m); (e.target as HTMLElement).setPointerCapture(e.pointerId) }
  })
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) padEl.addEventListener(ev, (e) => {
    const m = (e.target as HTMLElement).closest<HTMLElement>('[data-move]')?.dataset.move
    if (m) padHeld.delete(m)
  })
  fsEl.addEventListener('click', toggleFullscreen)
  
  document.addEventListener('pointerlockchange', () => { S.lookDX = 0; S.lookDY = 0; if (S.view === 'walk') renderHint() })
  document.addEventListener('fullscreenchange', () => { fsEl.textContent = document.fullscreenElement ? '전체화면 끝내기 (G)' : '전체화면 (G)' })
}

