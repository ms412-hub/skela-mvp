// 마우스 입력: 고르기, 끌기, 벽 그리기, 문·창문 넣기, 카메라 끌기·돌리기, 도구와 안내 문구
import * as THREE from 'three'
import type { Vec } from '../../Plan.ts'
import * as P from '../../Plan.ts'
import { fitOrthoSpan, type VCamera } from '../camera.ts'
import * as PR from '../project.ts'
import { turnCameraBy, angleDelta, slideCamera, aimYaw, aimHandle } from '../cameraAim.ts'
import type { Sel, Tool, Ref } from './types.ts'
import { S } from './state.ts'
import { MOVE_SNAP, GRID, coarse, PILOT_ENABLED } from './config.ts'
import { cssVar, toast } from './dom.ts'
import { applyHighlight, furnGroups, gizmo, helpers, isLocked, normDeg, rebuild, renderer, scene, world } from './scene.ts'
import { hintEl, measureEl, viewEl } from './elements.ts'
import { camById, commit, commitProject, select } from './store.ts'
import { interact, lockMouse, mouseLocked } from './walk.ts'
import { activeOrbit, applyLook, setView } from './view.ts'
import { commitPilot, pilotLook, updateCamHelpers } from './cameras.ts'
import { FLOOR_ITEMS, isFree, snapToWall } from '../placement.ts'
import { cutAway } from './section.ts'
import { pickClick, pickHint } from './drawingsUi.ts'
import { closeFurnMenu, openFurnMenu } from './furnMenu.ts'
import { annoClick, annoHint, annoMove, cancelDraft, isAnnoTool, pickAnno } from './cadView.ts'
import { addRoom, parseSize, roomEdges } from '../housing.ts'
import { roomIndexAt } from '../cad.ts'

/* ───── 입력 ───── */
export const ray = new THREE.Raycaster(), ndc = new THREE.Vector2()
export const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
export function setRay(e: PointerEvent | MouseEvent) {
  const r = renderer.domElement.getBoundingClientRect()
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
  ray.setFromCamera(ndc, S.camera)
}
// 바닥에 까는 가구(타일·러그)는 바닥처럼 다룬다: 클릭으로는 고르지 않는다(방 구성 목록에서 고른다)
const isFloorItem = (id: string) => FLOOR_ITEMS.has(S.plan.furniture.find((f) => f.id === id)?.type ?? '')
export function pick(e: PointerEvent, skipFloorItems = false): Ref | null {
  setRay(e)
  for (const h of ray.intersectObjects(world.children, true)) {
    const ref = h.object.userData.ref as Ref | undefined
    if (!ref || !h.object.visible) continue
    if (cutAway(h.point)) continue // 단면으로 잘려 안 보이는 자리
    if (skipFloorItems && ref.kind === 'furniture' && isFloorItem(ref.id)) continue
    const mat = (h.object as THREE.Mesh).material as THREE.MeshStandardMaterial
    if (ref.kind !== 'furniture' && mat.transparent && mat.opacity < 0.5) continue
    return ref
  }
  return null
}
export function groundPoint(e: PointerEvent | MouseEvent): Vec | null {
  setRay(e)
  const v = new THREE.Vector3()
  return ray.ray.intersectPlane(ground, v) ? { x: v.x, y: v.z } : null
}
export function wallSnap(p: Vec): Vec {
  for (const w of S.plan.walls) for (const q of [w.a, w.b]) if (P.dist(p, q) < 25) return { ...q }
  let s = P.snapVec(p, GRID)
  if (S.wallStart) {
    const dx = s.x - S.wallStart.x, dy = s.y - S.wallStart.y
    if (Math.abs(dy) < Math.abs(dx) * 0.14) s = { x: s.x, y: S.wallStart.y }
    else if (Math.abs(dx) < Math.abs(dy) * 0.14) s = { x: S.wallStart.x, y: s.y }
  }
  return s
}
export const preview = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x2c6b58, transparent: true, opacity: 0.45, depthWrite: false }))
export const dot = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 2, 20), new THREE.MeshBasicMaterial({ color: 0x2c6b58 }))
export function showWallPreview(p: Vec | null, e?: PointerEvent) {
  const col = new THREE.Color(cssVar('--accent'))
  ;(preview.material as THREE.MeshBasicMaterial).color = col
  ;(dot.material as THREE.MeshBasicMaterial).color = col
  if (!p) { preview.visible = dot.visible = false; measureEl.hidden = true; return }
  dot.visible = true
  dot.position.set(p.x, 1, p.y)
  if (!S.wallStart) { preview.visible = false; measureEl.hidden = true; return }
  const len = P.dist(S.wallStart, p)
  preview.visible = len > 1
  preview.scale.set(Math.max(len, 1), P.WALL_HEIGHT, P.WALL_THICKNESS)
  preview.position.set((S.wallStart.x + p.x) / 2, P.WALL_HEIGHT / 2, (S.wallStart.y + p.y) / 2)
  preview.rotation.y = -Math.atan2(p.y - S.wallStart.y, p.x - S.wallStart.x)
  if (e) {
    const r = viewEl.getBoundingClientRect()
    measureEl.hidden = false
    measureEl.style.left = `${e.clientX - r.left}px`
    measureEl.style.top = `${e.clientY - r.top}px`
    measureEl.textContent = S.typed ? `길이 ${S.typed} cm · Enter` : `${Math.round(len)} cm · 숫자+Enter로 길이`
  }
}

/* 방 도구 (하우징 시험판): 두 모서리를 누르면 벽 네 개. 이미 있는 벽과 겹치는 변은 그 벽을 같이 쓴다 */
export const roomPrev = new THREE.Group()
for (let i = 0; i < 4; i++) roomPrev.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), preview.material))
export function showRoomPreview(p: Vec | null, e?: PointerEvent) {
  ;(preview.material as THREE.MeshBasicMaterial).color = new THREE.Color(cssVar('--accent'))
  dot.visible = !!p
  if (p) dot.position.set(p.x, 1, p.y)
  if (!p || !S.roomStart) { roomPrev.visible = false; measureEl.hidden = true; return }
  roomEdges(S.roomStart, p).forEach(([a, b], i) => {
    const m = roomPrev.children[i], len = P.dist(a, b)
    m.visible = len > 1
    m.scale.set(Math.max(len, 1), P.WALL_HEIGHT, P.WALL_THICKNESS)
    m.position.set((a.x + b.x) / 2, P.WALL_HEIGHT / 2, (a.y + b.y) / 2)
    m.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x)
  })
  roomPrev.visible = true
  if (e) {
    const r = viewEl.getBoundingClientRect()
    measureEl.style.left = `${e.clientX - r.left}px`
    measureEl.style.top = `${e.clientY - r.top}px`
  }
  measureEl.hidden = false
  const w = Math.round(Math.abs(p.x - S.roomStart.x)), h = Math.round(Math.abs(p.y - S.roomStart.y))
  measureEl.textContent = S.typed ? `크기 ${S.typed} cm · Enter` : `${w} × ${h} cm · 숫자로: 400 300 Enter`
}
export function roomTo(p: Vec) {
  S.typed = ''
  if (!S.roomStart) { S.roomStart = p; showRoomPreview(p); renderHint(); return }
  const a = S.roomStart
  const w = Math.round(Math.abs(p.x - a.x)), h = Math.round(Math.abs(p.y - a.y))
  const r = addRoom(S.plan, a, p)
  if (w < P.MIN_WALL || h < P.MIN_WALL) toast('방이 너무 작아요. 반대쪽 모서리를 더 멀리 눌러요.')
  else if (!r.added) toast('이미 벽으로 둘러싸인 자리예요.')
  else { commit(r.plan); toast(`방을 만들었어요 (${w} × ${h} cm).${r.added < 4 ? ' 붙은 벽은 같이 써요.' : ''}`) }
  endRoom()
}
export function endRoom() { S.roomStart = null; showRoomPreview(null); renderHint() }
// 방 도구에서 크기를 숫자로: "400 300" Enter (마우스 쪽으로)
export function roomKey(e: KeyboardEvent): boolean {
  if (S.tool !== 'room' || !S.roomStart || !editable()) return false
  const k = e.key
  if (/^[0-9]$/.test(k) || k === '.') S.typed = (S.typed + k).slice(0, 12)
  else if ([' ', 'x', 'X', '*', ','].includes(k) && S.typed && !S.typed.includes(' ')) S.typed += ' '
  else if (k === 'Backspace' && S.typed) S.typed = S.typed.slice(0, -1)
  else if (k === 'Enter' && S.typed) {
    e.preventDefault()
    const sz = parseSize(S.typed), s = S.roomStart
    S.typed = ''
    if (!sz) { toast('가로와 세로를 띄어서 쳐요. 예: 400 300'); showRoomPreview(S.lastG); return true }
    const t = S.lastG ?? { x: s.x + 1, y: s.y + 1 }
    roomTo({ x: s.x + (t.x >= s.x ? 1 : -1) * sz.w, y: s.y + (t.y >= s.y ? 1 : -1) * sz.h })
    return true
  } else return false
  e.preventDefault()
  showRoomPreview(S.lastG)
  return true
}

// 오른쪽 버튼 끌기: 고른 카메라를 마우스로 돌리거나(Shift: 옮기기). 오른쪽 패널의 숫자 입력은 그대로 쓴다
export function pointAtHeight(e: PointerEvent, h: number): Vec | null {
  setRay(e)
  const v = new THREE.Vector3()
  return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -h), v) ? { x: v.x, y: v.z } : null
}
// 끈 위치로 카메라 계산: 원근 카메라 몸통은 그 자리로, 직교 카메라 몸통은 보는 점을 중심으로 돈다. 보는 점을 끌면 직교 카메라는 통째로 옮겨진다
export function draggedCamera(c: VCamera, part: 'body' | 'target', g: Vec): VCamera {
  const q = { x: P.snapTo(g.x, MOVE_SNAP), y: P.snapTo(g.y, MOVE_SNAP) }
  const n: VCamera = { ...c, pos: { ...c.pos }, target: { ...c.target } }
  if (part === 'target') {
    const dx = q.x - c.target.x, dy = q.y - c.target.y
    n.target.x = q.x; n.target.y = q.y
    if (c.projection === 'orthographic') { n.pos.x += dx; n.pos.y += dy }
  } else if (c.projection === 'perspective') {
    n.pos.x = q.x; n.pos.y = q.y
  } else {
    const lh = Math.hypot(c.pos.x - c.target.x, c.pos.y - c.target.y) || 1
    const ux = q.x - c.target.x, uy = q.y - c.target.y, ul = Math.hypot(ux, uy) || 1
    n.pos.x = c.target.x + (ux / ul) * lh; n.pos.y = c.target.y + (uy / ul) * lh
  }
  if (Math.hypot(n.pos.x - n.target.x, n.pos.y - n.target.y, n.pos.h - n.target.h) < 20) return c // 너무 가까우면 그대로
  return n
}
// 겹치는 자리에 있는 동안 가구를 빨갛게 보여 준다
function tintFurniture(grp: THREE.Object3D, bad: boolean) {
  if (!bad) { applyHighlight(); return }
  grp.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m && (o as THREE.Mesh).isMesh) { m.emissive = new THREE.Color(0xd0433a); m.emissiveIntensity = 0.7 } })
}
export const editable = () => !S.stack && S.view !== 'cam'

// 고른 가구의 몸통을 누르면 가구를 통째로 끈다. 이동 손잡이(화살표)의 안쪽(가운데 근처)이 몸통과 겹쳐도 손잡이보다 가구가 먼저.
// 화살표 끝(손잡이 길이의 GIZMO_INNER 바깥)이나 몸통 밖의 손잡이는 그대로 한 방향 이동에 쓴다
export const GIZMO_INNER = 0.42 // 손잡이 길이 단위(화살촉이 0.5 근처)
export const gizmoPicker = () => (gizmo as unknown as { _gizmo: { picker: Record<string, THREE.Object3D> } })._gizmo.picker.translate
export function gizmoHitLocal(e: PointerEvent | MouseEvent): number | null {
  if (!gizmo.object || gizmo.mode !== 'translate') return null
  setRay(e)
  const hit = ray.intersectObject(gizmoPicker(), true).find((h) => h.object.visible && h.object.scale.x > 1e-6)
  if (!hit) return null
  const c = gizmo.object.getWorldPosition(new THREE.Vector3())
  return hit.point.distanceTo(c) / hit.object.scale.x
}
export function bodyBeatsGizmo(e: PointerEvent | MouseEvent): boolean {
  if (S.sel?.kind !== 'furniture' || gizmo.axis === null || gizmo.dragging) return false
  const local = gizmoHitLocal(e)
  if (local === null || local >= GIZMO_INNER) return false
  const ref = pick(e as PointerEvent)
  return ref?.kind === 'furniture' && ref.id === S.sel.id
}

export function onClick(e: PointerEvent) {
  if (pickClick(e)) return
  if (annoClick(e)) return
  if (S.tool === 'wall') {
    const g = groundPoint(e)
    if (!g) return
    wallTo(wallSnap(g), e)
    return
  }
  if (S.tool === 'room') {
    const g = groundPoint(e)
    if (g) roomTo(wallSnap(g))
    return
  }
  if (S.tool === 'door' || S.tool === 'window') {
    const g = groundPoint(e)
    if (!g) return
    const near = P.nearestWall(S.plan, g, 60)
    if (!near) { toast('벽 가까이를 눌러주세요.'); return }
    const next = P.addOpening(S.plan, near.wall.id, near.t, S.tool)
    if (next === S.plan) { toast('다른 문·창문과 겹쳐서 넣을 수 없어요.'); return }
    commit(next)
    select({ kind: 'opening', id: next.openings[next.openings.length - 1].id })
    return
  }
  if (pickAnno(e)) return
  const ref = pick(e, true)
  if (ref?.kind === 'floor') {
    // 바닥을 누르면 그 방을 고른다 (방마다 바닥 재질). 집 밖·벽 위면 선택 해제
    const g = groundPoint(e)
    select(g && roomIndexAt(S.plan, g) >= 0 ? { kind: 'room', id: `${Math.round(g.x)},${Math.round(g.y)}` } : null)
    return
  }
  select(ref ? (ref as NonNullable<Sel>) : null)
}
// 벽 그리기에서 점 하나 (마우스 또는 숫자로 친 길이)
export function wallTo(p: Vec, e?: PointerEvent) {
  S.typed = ''
  if (!S.wallStart) { S.wallStart = p; showWallPreview(p, e); renderHint(); return }
  if (P.dist(S.wallStart, p) < P.MIN_WALL) { endWall(); return }
  const next = P.addWall(S.plan, S.wallStart, p)
  commit(next)
  const closed = S.plan.walls.some((w) => w !== next.walls[next.walls.length - 1] && (P.dist(w.a, p) < 1 || P.dist(w.b, p) < 1))
  S.wallStart = closed ? null : p
  if (closed) { toast('벽이 이어졌어요.'); showWallPreview(null) } else if (!e) showWallPreview(p)
  renderHint()
}
export function endWall() { S.wallStart = null; showWallPreview(null); renderHint() }
export function setTool(t: Tool) {
  // 치수·글씨·선은 평면 화면에서 그린다
  if (isAnnoTool(t) && S.view !== 'plan') { if (S.stack) { S.stack = false; rebuild() } setView('plan') }
  if (t !== S.tool) cancelDraft()
  S.tool = t
  if (t !== 'wall') endWall()
  if (t !== 'room' && S.roomStart) endRoom()
  if (t !== 'select') select(null)
  renderHint()
  document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === t))) // 위 줄 가구·벽 칸 포함
}
export function renderHint() {
  if (S.pick) { hintEl.textContent = pickHint(); return }
  if (S.view === 'walk') { hintEl.textContent = coarse ? '화면을 끌어 둘러보고, ▲▼ 앞뒤 · ◀▶ 옆으로 걸어요. 오르는 계단은 위층, 옆 내려가는 계단은 아래층.' : (mouseLocked() ? 'W A S D 걷기 · 마우스로 둘러보기 · F 또는 클릭 상호작용 · G 전체화면 · H 건물 쪽 보기 · Esc 마우스 풀기' : '화면을 클릭하면 마우스로 둘러봐요 · W A S D 걷기 · F 상호작용 · G 전체화면 · H 건물 쪽 보기 · P 프레임 표시 · Shift 빨리'); return }
  if (S.view === 'cam' && !PILOT_ENABLED) { hintEl.textContent = '카메라 시점이에요. 밝은 틀 안이 내보내기에 찍혀요. 위의 3D를 누르면 편집으로 돌아가요.'; return }
  if (S.view === 'cam') { hintEl.textContent = coarse ? '끌어서 둘러보고 화살표로 움직여요. −/+ 로 확대, 동그란 버튼으로 찰칵.' : '끌어서 둘러보고 W A S D로 이동, Q·E 높이, 휠로 확대. Space나 동그란 버튼으로 찰칵.'; return }
  if (S.stack) { hintEl.textContent = '모든 층을 쌓아서 보는 중이에요(보기 전용). 층 탭을 누르면 그 층 편집으로 돌아가요.'; return }
  const ah = annoHint()
  if (ah) { hintEl.textContent = ah; return }
  const hints: Record<'select' | 'wall' | 'room' | 'door' | 'window', string> = {
    select: S.sel?.kind === 'camera' && camById(S.sel.id)?.projection === 'perspective' ? '카메라 고른 상태: 앞의 동그란 점을 끌거나 오른쪽 버튼으로 끌면 그쪽을 바라봐요 · Alt+오른쪽 끌기: 위아래 · Shift+오른쪽 끌기: 옮기기' : S.sel?.kind === 'furniture' ? '고른 가구를 끌면 옮겨져요. 우클릭하면 돌리기·반전·맞추기·복사·삭제 메뉴. 다른 곳을 끌면 화면이 ' + (S.view === 'plan' ? '움직여요.' : '돌아가요.') : S.view === 'plan' ? '가구를 클릭해서 고른 뒤 끌어서 옮겨요. 가구를 우클릭하면 바로 메뉴. 끌면 화면이 움직여요.' : '가구를 클릭해서 고른 뒤 끌어서 옮겨요. 가구를 우클릭하면 바로 메뉴. 끌면 화면이 돌아가요.',
    wall: S.wallStart ? '다음 점을 눌러 벽을 만들어요. 숫자를 치고 Enter면 그 길이로. Esc로 끝내요.' : '바닥을 눌러 벽 시작점을 찍어요.',
    room: S.roomStart ? '반대쪽 모서리를 누르면 방이 생겨요. 크기를 숫자로 쳐도 돼요 (예: 400 300 Enter). Esc로 취소.' : '바닥을 눌러 방의 한 모서리를 찍어요. 있는 벽에 붙이면 그 벽을 같이 써요.',
    door: '문을 넣을 벽을 눌러요.',
    window: '창문을 넣을 벽을 눌러요.',
  }
  hintEl.textContent = hints[S.tool as 'select']
}

// 이벤트 연결 같은 시작 작업: main.ts가 원래 순서대로 부른다
export function initInput() {
  preview.visible = false
  scene.add(preview)
  dot.visible = false
  scene.add(dot)
  roomPrev.visible = false
  scene.add(roomPrev)
  
  viewEl.addEventListener('pointerdown', (e) => {
    if (e.target !== renderer.domElement) return
    S.down = { x: e.clientX, y: e.clientY }
    if (S.view === 'walk' && !coarse) {
      // 데스크톱: 한 번 누르면 마우스가 잠기고(누르고 있지 않아도) 움직임만으로 시점이 돌아간다. 잠긴 뒤 클릭은 상호작용
      e.stopPropagation() // 궤도 조작·기즈모가 같은 눌림을 가로채지 않게
      if (!mouseLocked()) lockMouse()
      else if (e.button === 0) interact()
      return
    }
    if (S.view === 'walk' || (S.view === 'cam' && PILOT_ENABLED)) { S.look = { x: e.clientX, y: e.clientY }; renderer.domElement.setPointerCapture(e.pointerId); return }
    if (e.button === 2 && editable() && (S.view === '3d' || S.view === 'plan') && S.sel?.kind === 'camera') {
      const c = camById(S.sel.id)
      if (c && c.projection === 'perspective' && c.floorId === S.project.currentFloorId) {
        e.preventDefault(); e.stopPropagation() // 오른쪽 끌기는 화면 이동 대신 카메라를 돌린다
        const g0 = pointAtHeight(e, c.pos.h)
        S.camRight = { id: c.id, start: c, x0: e.clientX, y0: e.clientY, slide: e.shiftKey, pitch: e.altKey && !e.shiftKey, g0, a0: g0 ? Math.atan2(g0.y - c.pos.y, g0.x - c.pos.x) : null, moved: false }
        activeOrbit().enabled = false
        renderer.domElement.setPointerCapture(e.pointerId)
        return
      }
    }
    // 가구 몸통 위 손잡이 안쪽을 눌렀으면 손잡이 대신 가구 끌기(기즈모가 이 눌림을 받지 않게 막는다)
    const bodyFirst = editable() && S.tool === 'select' && e.button === 0 && bodyBeatsGizmo(e)
    if (bodyFirst) { gizmo.axis = null; e.stopPropagation() }
    if (!editable() || S.tool !== 'select' || e.button !== 0 || gizmo.axis !== null || gizmo.dragging) return
    setRay(e)
    const ch = ray.intersectObjects(helpers.children, true).find((h) => h.object.userData.camPick)
    if (ch) {
      const { id, part } = ch.object.userData.camPick as { id: string; part: 'body' | 'target' }
      const c = camById(id)
      if (!c) return
      if (!(S.sel?.kind === 'camera' && S.sel.id === id)) select({ kind: 'camera', id })
      S.camDrag = { id, part, start: c, moved: false }
      activeOrbit().enabled = false
      renderer.domElement.setPointerCapture(e.pointerId)
      return
    }
    // 가구는 이미 고른 것만 끌어서 옮긴다. 고르지 않은 가구·바닥 위에서 끌면 화면이 돌고, 클릭(거의 안 움직이고 떼기)하면 고른다
    const ref = pick(e)
    if (ref?.kind === 'furniture' && S.sel?.kind === 'furniture' && S.sel.id === ref.id) {
      const f = S.plan.furniture.find((q) => q.id === ref.id)
      const g = groundPoint(e)
      if (!f || !g) return
      if (isLocked(f.id)) { toast('잠긴 가구예요. 오른쪽 속성에서 잠금을 풀면 옮길 수 있어요.'); return }
      S.drag = { id: f.id, ox: f.x - g.x, oy: f.y - g.y, moved: false, last: null, bad: false }
      activeOrbit().enabled = false
      renderer.domElement.setPointerCapture(e.pointerId)
    }
  }, { capture: true })
  
  viewEl.addEventListener('pointermove', (e) => {
    if (S.view === 'cam') {
      if (PILOT_ENABLED && S.look) { pilotLook(e.clientX - S.look.x, e.clientY - S.look.y); S.look = { x: e.clientX, y: e.clientY } }
      return
    }
    if (S.view === 'walk') {
      if (mouseLocked()) {
        // 브라우저가 가끔 보내는 비정상적으로 큰 한 번의 움직임(튐)은 무시한다
        const mx = Math.abs(e.movementX) > 250 ? 0 : e.movementX, my = Math.abs(e.movementY) > 250 ? 0 : e.movementY
        S.lookDX += mx; S.lookDY += my // 프레임마다 나눠서 반영한다(walkStep) — 마우스 이벤트가 고르지 않아도 화면이 부드럽게 돈다
        return
      }
      if (S.look) {
        S.yaw -= (e.clientX - S.look.x) * 0.005
        S.pitch = Math.max(-1.2, Math.min(1.2, S.pitch - (e.clientY - S.look.y) * 0.005))
        S.look = { x: e.clientX, y: e.clientY }
        applyLook()
      }
      return
    }
    // 가구 몸통 위에서는 손잡이 안쪽이 노랗게 켜지지 않게(누르면 가구가 통째로 움직인다는 것과 맞춘다)
    if (e.buttons === 0 && editable() && S.tool === 'select' && bodyBeatsGizmo(e)) gizmo.axis = null
    if (S.camRight) {
      const r = S.camRight
      const dx = e.clientX - r.x0, dy = e.clientY - r.y0
      if (!r.moved && Math.hypot(dx, dy) < 3) return
      r.moved = true
      if (r.slide) {
        const g = pointAtHeight(e, r.start.pos.h)
        if (g && r.g0) S.camDraft = slideCamera(r.start, g.x - r.g0.x, g.y - r.g0.y)
      } else if (r.pitch) S.camDraft = turnCameraBy(r.start, 0, -dy * 0.004) // Alt: 위아래만
      else {
        // 커서가 카메라 둘레를 돈 각도만큼 시선이 따라간다 — 화면에서 보이는 방향 그대로 (위에서 보든 비스듬히 보든)
        const g = pointAtHeight(e, r.start.pos.h)
        if (g && r.a0 !== null && Math.hypot(g.x - r.start.pos.x, g.y - r.start.pos.y) > 15) S.camDraft = turnCameraBy(r.start, angleDelta(r.a0, Math.atan2(g.y - r.start.pos.y, g.x - r.start.pos.x)), 0)
      }
      updateCamHelpers()
      return
    }
    if (S.camDrag) {
      if (S.down && Math.hypot(e.clientX - S.down.x, e.clientY - S.down.y) > 3) S.camDrag.moved = true
      if (!S.camDrag.moved) return
      const c = S.camDrag.start
      const L = Math.hypot(c.pos.x - c.target.x, c.pos.y - c.target.y, c.pos.h - c.target.h)
      if (S.camDrag.part === 'target' && c.projection === 'perspective') {
        // 방향 손잡이를 끌면 카메라가 그쪽을 바라본다(자리·시선 길이·위아래는 그대로)
        const hp = aimHandle(c)
        const g = pointAtHeight(e, hp.h)
        if (g && Math.hypot(g.x - c.pos.x, g.y - c.pos.y) > 10) { S.camDraft = aimYaw(c, Math.atan2(g.y - c.pos.y, g.x - c.pos.x)); updateCamHelpers() }
        return
      }
      const h = S.camDrag.part === 'target' ? c.target.h : c.projection === 'orthographic' && L > 600 ? c.target.h + ((c.pos.h - c.target.h) / L) * 600 : c.pos.h
      const g = pointAtHeight(e, h)
      if (!g) return
      S.camDraft = draggedCamera(c, S.camDrag.part, g)
      updateCamHelpers()
      return
    }
    if (S.drag) {
      const g = groundPoint(e), grp = furnGroups.get(S.drag.id)
      if (!g || !grp) return
      if (S.down && Math.hypot(e.clientX - S.down.x, e.clientY - S.down.y) > 3) S.drag.moved = true
      if (!S.drag.moved) return
      const f = S.plan.furniture.find((q) => q.id === S.drag!.id)
      if (!f) return
      // 벽 가까이 가면 뒷면이 벽에 붙고, 다른 가구·벽과 겹치는 자리는 빨갛게 표시한다. Alt를 누른 채 끌면 자유롭게 놓는다
      let cand = { ...f, x: P.snapTo(g.x + S.drag.ox, MOVE_SNAP), y: P.snapTo(g.y + S.drag.oy, MOVE_SNAP) }
      const auto = S.autoPlace !== e.altKey // Alt는 지금 설정을 잠깐 반대로
      if (auto) cand = snapToWall(S.plan, cand)
      grp.position.x = cand.x; grp.position.z = cand.y
      grp.rotation.y = -THREE.MathUtils.degToRad(cand.rot)
      const bad = auto && !isFree(S.plan, cand)
      if (!bad) S.drag.last = { x: cand.x, y: cand.y, rot: cand.rot }
      if (bad !== S.drag.bad) { S.drag.bad = bad; tintFurniture(grp, bad) }
      return
    }
    if (annoMove(e)) return
    if (S.tool === 'room' && editable()) { const g = groundPoint(e); const p = g && wallSnap(g); if (p) S.lastG = p; showRoomPreview(p, e) }
    if (S.tool === 'wall' && editable()) { const g = groundPoint(e); const p = g && wallSnap(g); if (p) S.lastG = p; showWallPreview(p, e) }
  })
  
  // 평면·3D에서는 브라우저 우클릭 메뉴 대신 가구 메뉴(오른쪽 끌기는 그대로 화면 이동)
  viewEl.addEventListener('contextmenu', (e) => { if (S.view === '3d' || S.view === 'plan') e.preventDefault() })
  viewEl.addEventListener('pointerup', (e) => {
    const wasClick = !!S.down && Math.hypot(e.clientX - S.down.x, e.clientY - S.down.y) < 6
    S.down = null; S.look = null
    if (S.view === 'cam') { commitPilot(); return }
    // 우클릭(끌지 않고 뗌): 가구 위면 고르고 그 자리에 메뉴
    if (e.button === 2 && !S.camRight) {
      if (wasClick && e.target === renderer.domElement && editable() && (S.view === '3d' || S.view === 'plan') && S.tool === 'select') {
        const r = pick(e)
        if (r?.kind === 'furniture') { if (S.sel?.kind !== 'furniture' || S.sel.id !== r.id) select({ kind: 'furniture', id: r.id }); openFurnMenu(r.id, e.clientX, e.clientY); return }
      }
      closeFurnMenu()
    }
    if (S.camRight) {
      const r = S.camRight, draft = S.camDraft
      S.camRight = null; S.camDraft = null
      activeOrbit().enabled = S.view !== 'walk'
      if (r.moved && draft) { commitProject(PR.upsertCamera(S.project, draft)); toast(r.slide ? '카메라를 옮겼어요.' : '카메라를 돌렸어요.') } else updateCamHelpers()
      return
    }
    if (S.camDrag) {
      const d = S.camDrag
      S.camDrag = null
      activeOrbit().enabled = S.view !== 'walk'
      const draft = S.camDraft
      S.camDraft = null
      if (d.moved && draft) {
        // 직교 카메라를 돌렸으면 바뀐 방향에서 집이 꽉 차게 찍는 범위를 다시 맞춘다
        const fl = S.project.floors.find((f) => f.id === draft.floorId)
        const fixed = draft.projection === 'orthographic' && d.part === 'body' && fl ? { ...draft, orthoSpan: fitOrthoSpan(draft, P.planBounds(fl.plan)) } : draft
        commitProject(PR.upsertCamera(S.project, fixed))
        toast(d.part === 'body' ? '카메라 자리를 옮겼어요.' : '카메라가 보는 곳을 바꿨어요.')
      }
      else updateCamHelpers()
      return
    }
    if (S.drag) {
      const d = S.drag
      S.drag = null
      activeOrbit().enabled = S.view !== 'walk'
      const grp = furnGroups.get(d.id)
      if (d.moved && grp) {
        const f = S.plan.furniture.find((q) => q.id === d.id)
        const to = d.bad ? d.last : { x: Math.round(grp.position.x), y: Math.round(grp.position.z), rot: normDeg(Math.round(-THREE.MathUtils.radToDeg(grp.rotation.y))) }
        if (d.bad) toast(d.last ? '다른 가구나 벽과 겹쳐서, 마지막으로 비어 있던 자리에 뒀어요. (자동 정렬을 끄거나 Alt를 누른 채 끌면 자유롭게 놓아요)' : '겹치는 자리라 옮기지 못했어요. (자동 정렬을 끄거나 Alt를 누른 채 끌면 자유롭게 놓아요)')
        if (f && to && (to.x !== f.x || to.y !== f.y || to.rot !== f.rot)) commit(P.updateFurniture(S.plan, d.id, to))
        else rebuild() // 바뀐 것이 없으면 화면만 원래대로
      }
      return
    }
    if (!wasClick || e.target !== renderer.domElement || !editable() || S.view === 'walk' || gizmo.dragging) return
    onClick(e)
  })
}

