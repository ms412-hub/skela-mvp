// three.js 편집 장면: 렌더러, 조명, 편집 카메라, 궤도 조작, 기즈모, 장면 다시 만들기, 강조
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js'
import * as P from '../../Plan.ts'
import { buildBoxesV2, type FurnitureV2 } from '../scene2.ts'
import * as PR from '../project.ts'
import type { Ref } from './types.ts'
import { S } from './state.ts'
import { MOVE_SNAP } from './config.ts'
import { cssVar, toast } from './dom.ts'
import { addLights, aimSun, disposeGroup } from './threeUtil.ts'
import { addBoxes, rectsGeometry } from './sceneBoxes.ts'
import { roomIndexAt, roomRects } from '../cad.ts'
import { exteriorTexOf } from '../surfaces.ts'
import { viewEl } from './elements.ts'
import { activeOrbit, setWallBlend } from './view.ts'
import { updateCamHelpers } from './cameras.ts'
import { commit, roomSelPoint } from './store.ts'
import { wallsToFloorGap } from '../house.ts'
import { buildRoof } from './roofMesh.ts'
import { isFree, snapToWall, walkSolids } from '../placement.ts'
import { applySection } from './section.ts'
import { syncUnderlay } from './underlay.ts'
import { TIMES, sunOffset } from '../housing.ts'
import { furnitureTypeV2 } from '../catalog2.ts'
import { modelLevel, modelsOn } from './models.ts'
import { setHqEnvLevel } from './hqMaterials.ts'

/* ───── three.js 편집 장면 ───── */
export const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }) // alpha: CAD 보기에서 뒤의 도면이 보이게
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
viewEl.prepend(renderer.domElement)
export const scene = new THREE.Scene()
// 걷기에서는 하늘색 배경과 먼 곳 안개(지평선)로 바깥에서도 위아래·방향을 알 수 있게 한다. 편집 보기는 화면 테마색
export const SKY = 0xbcd3e6
// 시간대 조명: 평면은 늘 낮. 3D는 낮이 아니면 하늘색 바탕
const lightTime = () => (S.view === 'plan' ? 'day' : S.tod)
export function applyTheme() {
  const walk = S.view === 'walk', sky = TIMES[lightTime()].sky
  scene.background = new THREE.Color(walk || (S.view !== 'plan' && S.tod !== 'day') ? sky : cssVar('--viewport'))
  scene.fog = walk ? new THREE.Fog(sky, 2500, 9000) : null
}
applyTheme()
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme)
new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-ab-theme'] })

export const sun = addLights(scene)
export const hemi = scene.children.find((o) => (o as THREE.HemisphereLight).isHemisphereLight) as THREE.HemisphereLight
// 해 색·세기·방향과 하늘빛을 시간대에 맞춘다. 저녁·밤에는 천장 조명을 켠다
// 밤에 켜지는 조명: 펜던트와 Kenney 조명(스탠드·천장등)
export const isLamp = (type: string) => type === 'pendant' || (furnitureTypeV2(type)?.pack === 'kenney' && furnitureTypeV2(type)?.category === 'lighting')
const HQ_ENV = { morning: 0.9, day: 1, evening: 0.6, night: 0.28 }
// 켠 조명의 빛: 고급 모양은 전구만 환하게(갓은 은은하게), 그 밖의 모양은 전체를 은은하게
export function lampGlow(g: THREE.Object3D, on: boolean) {
  g.traverse((o) => {
    const m = o as THREE.Mesh, mat = m.material as THREE.MeshStandardMaterial | undefined
    if (!m.isMesh || !mat?.emissive) return
    const k = mat.userData.hqKind as string | undefined
    mat.emissive.setHex(!on ? 0x000000 : k === 'glow' ? 0xffe6b0 : 0xffd08a)
    mat.emissiveIntensity = !on ? 0 : k === 'glow' ? 1 : k ? 0.1 : 0.45
  })
}
// 켠 TV의 화면 빛 (화면 색인 면만)
export function tvGlow(g: THREE.Object3D, on: boolean) {
  g.traverse((o) => {
    const m = o as THREE.Mesh, mat = m.material as THREE.MeshStandardMaterial | undefined
    if (!m.isMesh || !mat?.emissive || mat.color.getHexString() !== '1d1f22') return
    mat.emissive.setHex(on ? 0x5a8fc8 : 0x000000); mat.emissiveIntensity = on ? 0.35 : 0
  })
}
export function applyLightTime() {
  const L = TIMES[lightTime()]
  hemi.color.setHex(L.hemiSky); hemi.groundColor.setHex(L.hemiGround); hemi.intensity = L.hemi
  setHqEnvLevel(HQ_ENV[lightTime()], world) // 고급 재질에 비치는 빛도 시간대에 맞춘다 (밤에는 어둡게)
  sun.color.setHex(L.sunColor); sun.intensity = L.sun
  const size = sun.shadow.camera.right / 0.8, o = sunOffset(lightTime(), size), t = sun.target.position
  sun.position.set(t.x + o.x, t.y + o.y, t.z + o.z)
  sun.shadow.camera.far = Math.max(sun.shadow.camera.far, size * 4)
  sun.shadow.camera.updateProjectionMatrix()
  renderer.shadowMap.needsUpdate = true
  if (!L.lamps) return
  for (const [id, g] of furnGroups) {
    const f = S.plan.furniture.find((q) => q.id === id)
    if (!f || !isLamp(f.type) || g.userData.on) continue
    g.userData.on = true
    lampGlow(g, true)
    const light = new THREE.PointLight(0xffd9a0, 1.1, 700, 0)
    light.position.set(0, f.type === 'pendant' ? 150 : f.h * 0.8, 0); g.add(light); g.userData.light = light
  }
}

export const persp = new THREE.PerspectiveCamera(50, 1, 10, 30000)
export const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -10000, 10000)
S.camera = persp
export const orbit3d = new OrbitControls(persp, renderer.domElement)
orbit3d.enableDamping = true
orbit3d.maxPolarAngle = Math.PI * 0.49
orbit3d.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
export const orbitPlan = new OrbitControls(ortho, renderer.domElement)
orbitPlan.enableRotate = false
orbitPlan.screenSpacePanning = true
orbitPlan.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
orbitPlan.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN }
orbitPlan.enabled = false

export const gizmo = new TransformControls(persp, renderer.domElement)
gizmo.setTranslationSnap(MOVE_SNAP)
gizmo.setRotationSnap(THREE.MathUtils.degToRad(15))
gizmo.setSize(0.8)
export const gizmoHelper = gizmo.getHelper()
scene.add(gizmoHelper)
gizmo.addEventListener('dragging-changed', (e) => {
  const dragging = (e as unknown as { value: boolean }).value
  activeOrbit().enabled = !dragging
  if (!dragging) commitGizmo()
})

export const world = new THREE.Group()
scene.add(world)
export const helpers = new THREE.Group() // 카메라 아이콘: 편집 화면에만, 내보내기에는 없다
scene.add(helpers)
export const furnGroups = new Map<string, THREE.Group>()
// 자동문: 문짝을 경첩(문 한쪽 끝) 축의 묶음(pivot)에 넣어 돌린다. 걷기 모드에서 가까이 가면 열린다
export const DOOR_OPEN_DIST = 130 // cm: 이 안으로 오면 열린다
export const DOOR_OPEN_ANGLE = (85 * Math.PI) / 180


export function rebuild() {
  renderer.shadowMap.needsUpdate = true
  if (gizmo.object) gizmo.detach()
  disposeGroup(world)
  furnGroups.clear()
  S.wallFades = []
  S.wallSolids = []
  S.doorLeaves = []
  // 집 바깥은 한 색: 프로젝트의 바깥벽색(정하지 않았으면 1층 벽 색)으로 모든 층의 바깥 겉면을 칠한다
  const ext = { color: PR.exteriorColor(S.project), tex: exteriorTexOf(S.project) }
  const tx = modelsOn(S.detail) // 벽·바닥 무늬는 가구 모양 "보통"일 때만 ("간단"은 색만)
  if (S.stack) {
    S.project.floors.forEach((f) => { const pl = wallsToFloorGap(f.plan, S.project.floorGap); addBoxes(world, pl, buildBoxesV2(pl), PR.floorElevation(S.project, f.id), false, undefined, ext, modelLevel(S.detail), tx) }) // 층 사이 틈이 안 보이게 벽을 층 간격까지
    const rf = buildRoof(S.project)
    if (rf) world.add(rf)
    const all = S.project.floors.map((f) => P.planBounds(f.plan))
    aimSun(sun, { x0: Math.min(...all.map((b) => b.x0)), y0: Math.min(...all.map((b) => b.y0)), x1: Math.max(...all.map((b) => b.x1)), y1: Math.max(...all.map((b) => b.y1)) }, S.project.floors.length * S.project.floorGap)
  } else {
    // 걷기에서는 층 사이 틈이 안 보이게 벽을 층 간격까지 올리고, 다른 층을 미리 만들어 둔다(1층 밖에 나가면 보인다)
    const walkMulti = S.view === 'walk' && (S.project.floors.length > 1 || (S.project.roof?.kind ?? 'none') !== 'none')
    const shown = walkMulti ? wallsToFloorGap(S.plan, S.project.floorGap) : S.plan
    const built = addBoxes(world, shown, buildBoxesV2(shown), 0, true, undefined, ext, modelLevel(S.detail), tx)
    built.furn.forEach((g, id) => furnGroups.set(id, g))
    S.wallFades = built.fades; S.wallSolids = built.solids; S.doorLeaves = built.doors
    S.furnSolids = walkSolids(S.plan)
    aimSun(sun, P.planBounds(S.plan))
    otherFloors = null
    if (walkMulti) {
      const base = PR.floorElevation(S.project, S.project.currentFloorId)
      otherFloors = new THREE.Group()
      for (const f of S.project.floors) {
        if (f.id === S.project.currentFloorId) continue
        const pl = wallsToFloorGap(f.plan, S.project.floorGap)
        addBoxes(otherFloors, pl, buildBoxesV2(pl), PR.floorElevation(S.project, f.id) - base, false, undefined, ext, modelLevel(S.detail), tx)
      }
      const rf = buildRoof(S.project, base)
      if (rf) otherFloors.add(rf)
      otherFloors.visible = false
      world.add(otherFloors)
    }
  }
  // 걷기용 땅: 지금 층 바닥 높이 기준으로 1층 땅 높이에 둔다
  // 안개 끝(90m)보다 넓게 깔아 땅 끝이 보이지 않게 한다
  const bb = P.planBounds(S.plan), span = Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0) + 2 * 9000
  lawn.scale.set(span, span, 1)
  lawn.position.set((bb.x0 + bb.x1) / 2, -PR.floorElevation(S.project, S.project.currentFloorId) - 2.5, (bb.y0 + bb.y1) / 2)
  lawn.visible = S.view === 'walk' && !S.stack
  const b = P.planBounds(S.plan)
  grid.position.set((b.x0 + b.x1) / 2, -2.5, (b.y0 + b.y1) / 2)
  if (S.view === 'walk') setWallBlend(false)
  applyLightTime()
  applyHighlight()
  attachGizmo()
  updateCamHelpers()
  applySection()
  syncUnderlay()
}

// 걷기에서 다른 층들(1층 밖에 나가면 보인다). rebuild가 걷기 보기에서만 만든다
export let otherFloors: THREE.Group | null = null
// 걷기에서 밟는 땅 (편집 보기에서는 격자를 쓴다)
export const lawn = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x9aa58f, roughness: 1 }))
lawn.rotation.x = -Math.PI / 2
lawn.receiveShadow = true
lawn.visible = false
scene.add(lawn)
export const grid = new THREE.GridHelper(4000, 80, 0x7a857f, 0x9aa39e)
;(grid.material as THREE.Material).transparent = true
;(grid.material as THREE.Material).opacity = 0.35
scene.add(grid)

// 고른 것 표시: 색은 아주 살짝만 물들이고(원래 색이 보이게), 둘레에 얇은 테두리 상자를 그린다
// 테두리는 매 프레임 고른 물체를 따라가서, 화살표로 끄는 동안에도 붙어 다닌다
const selTargets: THREE.Object3D[] = []
class SelBox extends THREE.Box3Helper {
  override updateMatrixWorld(force?: boolean) {
    this.box.makeEmpty()
    for (const t of selTargets) this.box.expandByObject(t)
    if (!this.box.isEmpty()) this.box.expandByScalar(3)
    super.updateMatrixWorld(force)
  }
}
const selBox = new SelBox(new THREE.Box3(), 0xffffff)
selBox.visible = false
selBox.renderOrder = 999
;(selBox.material as THREE.LineBasicMaterial).depthTest = false
;(selBox.material as THREE.LineBasicMaterial).transparent = true
scene.add(selBox)
export function applyHighlight() {
  const accent = new THREE.Color(cssVar('--accent'))
  // 고른 것 표시는 편집 화면(평면·3D)에서만. 걷기·카메라 보기는 실제 모습이라 원래 색으로 (선택 자체는 남겨 둔다)
  const editing = S.view === 'plan' || S.view === '3d'
  selTargets.length = 0
  world.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const ref = m.userData.ref as Ref | undefined
    const on = editing && !!S.sel && !!ref && ref.kind === S.sel.kind && ref.id === S.sel.id
    if (on) selTargets.push(m)
    const mat = m.material as THREE.MeshStandardMaterial
    if (!mat.emissive) return // 빛나는 색이 없는 재질(가구 밑 그늘)은 건드리지 않는다
    mat.emissive = on ? accent : new THREE.Color(0x000000)
    mat.emissiveIntensity = on ? 0.12 : 0
  })
  // 강조를 지우면서 켜 둔 조명·TV의 빛까지 지워지지 않게 다시 켠다 (고른 가구는 강조색이 먼저)
  for (const [id, g] of furnGroups) {
    if (!g.userData.on || (editing && S.sel?.kind === 'furniture' && S.sel.id === id)) continue
    const f = S.plan.furniture.find((q) => q.id === id)
    if (f && isLamp(f.type)) lampGlow(g, true)
    else if (f?.type === 'tv') tvGlow(g, true)
  }
  ;(selBox.material as THREE.LineBasicMaterial).color.copy(accent)
  selBox.visible = selTargets.length > 0
  // 고른 방: 방 바닥 모양에 옅은 강조색을 덮는다
  roomHi.geometry.dispose()
  const at = editing && !S.stack && S.sel?.kind === 'room' ? roomSelPoint(S.sel.id) : null
  const idx = at ? roomIndexAt(S.plan, at) : -1
  const geo = idx >= 0 ? rectsGeometry(roomRects(S.plan, idx)) : null
  roomHi.geometry = geo ?? new THREE.BufferGeometry()
  ;(roomHi.material as THREE.MeshBasicMaterial).color.copy(accent)
  roomHi.visible = !!geo
}
const roomHi = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22, depthWrite: false }))
roomHi.position.y = 0.6
roomHi.renderOrder = 998
roomHi.visible = false
scene.add(roomHi)

export const isLocked = (id: string) => (S.plan.furniture.find((f) => f.id === id) as FurnitureV2 | undefined)?.locked === true
export function attachGizmo() {
  const g = S.sel?.kind === 'furniture' && !isLocked(S.sel.id) ? furnGroups.get(S.sel.id) : undefined
  if (!g || !S.gizmoOn || S.view === 'walk' || S.view === 'cam' || S.stack) { if (gizmo.object) gizmo.detach(); return }
  gizmo.camera = S.camera
  gizmo.setMode(S.gizmoMode)
  gizmo.showX = gizmo.showZ = S.gizmoMode === 'translate'
  gizmo.showY = S.gizmoMode === 'rotate'
  gizmo.attach(g)
}
export const normDeg = (d: number) => ((d % 360) + 360) % 360
export function commitGizmo() {
  if (S.sel?.kind !== 'furniture') return
  const g = furnGroups.get(S.sel.id)
  const f = S.plan.furniture.find((q) => q.id === S.sel!.id)
  if (!g || !f) return
  // 화살표로 옮길 때도 벽에 붙이고, 겹치는 자리면 되돌린다(돌리기는 붙이지 않고 겹침만 본다)
  let cand = { ...f, x: Math.round(g.position.x), y: Math.round(g.position.z), rot: normDeg(Math.round(-THREE.MathUtils.radToDeg(g.rotation.y))) }
  if (S.autoPlace && S.gizmoMode === 'translate') cand = snapToWall(S.plan, cand)
  if (S.autoPlace && !isFree(S.plan, cand)) { toast('다른 가구나 벽과 겹쳐서 되돌렸어요. (자동 정렬을 끄면 자유롭게 놓아요)'); rebuild(); return }
  if (cand.x === f.x && cand.y === f.y && cand.rot === f.rot) { rebuild(); return }
  commit(P.updateFurniture(S.plan, S.sel.id, { x: cand.x, y: cand.y, rot: cand.rot }))
}

