// Skela Room v2 시제품: 기존 편집기(studio/main.ts, 수정하지 않음)를 바탕으로
// 1단계(층 탭, Plan v2, 계단)와 2단계(가상 카메라, 이미지·스프라이트·GLB·OBJ 내보내기)를 붙인 별도 화면.
// 계산은 모두 v2/*.ts 순수 함수에 있고 이 파일은 화면만 맡는다. 단위는 cm, 3D 파일을 쓸 때만 m로 바꾼다.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js'
import { createHistory } from '../../undoManager.ts'
import type { Opening, Plan, Vec, Wall } from '../Plan.ts'
import * as P from '../Plan.ts'
import { walkStart } from '../unityExport.ts'
import { findTemplate } from '../templates.ts'
import { CATALOG_V2, CATEGORY_NAME, furnitureTypeV2, type Category } from './catalog2.ts'
import { buildBoxesV2, cutawayWalls, isVisible, type FurnitureV2 } from './scene2.ts'
import { ASPECTS, PRESETS, PRESET_ORDER, aspectRatio, fitOrthoSpan, makeCamera, toThree, type Aspect, type OutFormat, type Preset, type SizeName, type VCamera } from './camera.ts'
import * as PR from './project.ts'
import { sampleProject } from './sample.ts'
import { arrivalYaw } from './arrival.ts'
import { turnCameraBy, angleDelta, slideCamera, aimYaw, aimHandle } from './cameraAim.ts'
import { fileName, outputSize } from './exportJob.ts'
import type { Sel, Tool, View, Ref } from './app/types.ts'
import { STORE_KEY, MOVE_SNAP, EYE, WALK_SPEED, GRID, coarse, CAMERA_ENABLED, PILOT_ENABLED, SHUTTER_ENABLED } from './app/config.ts'
import { layoutHtml } from './app/layout.ts'
import { $, cssVar, esc, num, opt, check, toast } from './app/dom.ts'
import { FORMAT_NAME, fname } from './app/labels.ts'
import { addLights, aimSun, disposeGroup, threeCam, frameRect } from './app/threeUtil.ts'
import { addBoxes, type WallFade, type DoorLeaf } from './app/sceneBoxes.ts'
import { initDownloads, saveFile, toBlob } from './app/files.ts'
import { initExport, openExport, renderImage } from './app/exporter.ts'
import { openFile } from './app/fileDialog.ts'
import { openCamManager } from './app/cameraManager.ts'
import '../studio/studio.css'
import './v2.css'



/* ───── 상태 ───── */
function loadSaved(): PR.Project | null {
  try { const raw = localStorage.getItem(STORE_KEY); return raw ? PR.fromAnyFile(JSON.parse(raw)).project : null } catch { return null }
}
let project: PR.Project = loadSaved() ?? sampleProject()
let plan: Plan = PR.currentFloor(project).plan
const hist = createHistory<PR.Project>(project)
let sel: Sel = null
let tool: Tool = 'select'
let view: View = '3d'
let stack = false // 전체 층 쌓아 보기 (보기 전용)
let gizmoMode: 'translate' | 'rotate' = 'translate'
let gizmoOn = !coarse
let wallStart: Vec | null = null
let camView: string | null = null // 'cam' 보기에서 보는 가상 카메라 id

const syncPlan = () => { plan = PR.currentFloor(project).plan }
const camById = (id: string) => project.cameras.find((c) => c.id === id)
const floorName = (id: string) => project.floors.find((f) => f.id === id)?.name ?? '?'
function commitProject(next: PR.Project) {
  if (!hist.commit(next)) return
  project = next
  syncPlan()
  if (sel && !findSel(sel)) sel = null
  changed()
}
const commit = (next: Plan) => commitProject(PR.setFloorPlan(project, project.currentFloorId, next))
function changed() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(PR.toProjectFile(project))) } catch { /* 저장 불가면 넘어간다 */ }
  // 카메라로 보는 중이면 속성 변경·되돌리기를 조종 중인 사본에도 반영
  if (view === 'cam' && camView && !pilotDirty) { const c = camById(camView); if (c) pilot = cloneCam(c) }
  rebuild()
  renderPanels()
}
function undo() { const p = hist.undo(); if (p) { project = p; syncPlan(); if (sel && !findSel(sel)) sel = null; changed() } }
function redo() { const p = hist.redo(); if (p) { project = p; syncPlan(); if (sel && !findSel(sel)) sel = null; changed() } }
function findSel(s: NonNullable<Sel>) {
  if (s.kind === 'furniture') return plan.furniture.find((f) => f.id === s.id) as FurnitureV2 | undefined
  if (s.kind === 'wall') return plan.walls.find((w) => w.id === s.id)
  if (s.kind === 'opening') return plan.openings.find((o) => o.id === s.id)
  return camById(s.id)
}
function select(s: Sel) { sel = s; applyHighlight(); attachGizmo(); updateCamHelpers(); renderPanels(); renderHint() }
// 층 바꾸기는 되돌리기 기록에 넣지 않는다 (보기 전환)
function switchFloor(id: string) {
  project = PR.selectFloor(project, id)
  syncPlan(); sel = null; endWall()
  changed()
  fit()
}

/* ───── 화면 뼈대 ───── */
const root = document.getElementById('room-app') as HTMLElement
root.innerHTML = layoutHtml()
const viewEl = $('rs-view'), hintEl = $('rs-hint'), measureEl = $('rs-measure'), padEl = $('rs-pad'), crossEl = $('rs-cross'), targetEl = $('rs-target'), fsEl = $('rs-fs'), fpsEl = $('rs-fps')
const previewEl = $('rs-preview'), frameEl = $('rs-frame'), fadeEl = $('rs-fade')


/* ───── three.js 편집 장면 ───── */
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
viewEl.prepend(renderer.domElement)
const scene = new THREE.Scene()
function applyTheme() { scene.background = new THREE.Color(cssVar('--viewport')) }
applyTheme()
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme)
new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

const sun = addLights(scene)

const persp = new THREE.PerspectiveCamera(50, 1, 10, 30000)
const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -10000, 10000)
let camera: THREE.Camera = persp
const orbit3d = new OrbitControls(persp, renderer.domElement)
orbit3d.enableDamping = true
orbit3d.maxPolarAngle = Math.PI * 0.49
orbit3d.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
const orbitPlan = new OrbitControls(ortho, renderer.domElement)
orbitPlan.enableRotate = false
orbitPlan.screenSpacePanning = true
orbitPlan.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
orbitPlan.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN }
orbitPlan.enabled = false

const gizmo = new TransformControls(persp, renderer.domElement)
gizmo.setTranslationSnap(MOVE_SNAP)
gizmo.setRotationSnap(THREE.MathUtils.degToRad(15))
gizmo.setSize(0.8)
const gizmoHelper = gizmo.getHelper()
scene.add(gizmoHelper)
gizmo.addEventListener('dragging-changed', (e) => {
  const dragging = (e as unknown as { value: boolean }).value
  activeOrbit().enabled = !dragging
  if (!dragging) commitGizmo()
})

const world = new THREE.Group()
scene.add(world)
const helpers = new THREE.Group() // 카메라 아이콘: 편집 화면에만, 내보내기에는 없다
scene.add(helpers)
const furnGroups = new Map<string, THREE.Group>()
let wallFades: WallFade[] = []
let wallSolids: { cx: number; cz: number; hw: number; hd: number; c: number; s: number }[] = []
// 자동문: 문짝을 경첩(문 한쪽 끝) 축의 묶음(pivot)에 넣어 돌린다. 걷기 모드에서 가까이 가면 열린다
let doorLeaves: DoorLeaf[] = []
const DOOR_OPEN_DIST = 130 // cm: 이 안으로 오면 열린다
const DOOR_OPEN_ANGLE = (85 * Math.PI) / 180


function rebuild() {
  renderer.shadowMap.needsUpdate = true
  if (gizmo.object) gizmo.detach()
  disposeGroup(world)
  furnGroups.clear()
  wallFades = []
  wallSolids = []
  doorLeaves = []
  if (stack) {
    project.floors.forEach((f) => addBoxes(world, f.plan, buildBoxesV2(f.plan), PR.floorElevation(project, f.id), false))
    const all = project.floors.map((f) => P.planBounds(f.plan))
    aimSun(sun, { x0: Math.min(...all.map((b) => b.x0)), y0: Math.min(...all.map((b) => b.y0)), x1: Math.max(...all.map((b) => b.x1)), y1: Math.max(...all.map((b) => b.y1)) }, project.floors.length * project.floorGap)
  } else {
    const built = addBoxes(world, plan, buildBoxesV2(plan), 0, true)
    built.furn.forEach((g, id) => furnGroups.set(id, g))
    wallFades = built.fades; wallSolids = built.solids; doorLeaves = built.doors
    aimSun(sun, P.planBounds(plan))
  }
  const b = P.planBounds(plan)
  grid.position.set((b.x0 + b.x1) / 2, -2.5, (b.y0 + b.y1) / 2)
  if (view === 'walk') setWallBlend(false)
  applyHighlight()
  attachGizmo()
  updateCamHelpers()
}

const grid = new THREE.GridHelper(4000, 80, 0x7a857f, 0x9aa39e)
;(grid.material as THREE.Material).transparent = true
;(grid.material as THREE.Material).opacity = 0.35
scene.add(grid)

function applyHighlight() {
  const accent = new THREE.Color(cssVar('--accent'))
  world.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const ref = m.userData.ref as Ref | undefined
    const on = !!sel && !!ref && ref.kind === sel.kind && ref.id === sel.id
    const mat = m.material as THREE.MeshStandardMaterial
    mat.emissive = on ? accent : new THREE.Color(0x000000)
    mat.emissiveIntensity = on ? 0.45 : 0
  })
}

const isLocked = (id: string) => (plan.furniture.find((f) => f.id === id) as FurnitureV2 | undefined)?.locked === true
function attachGizmo() {
  const g = sel?.kind === 'furniture' && !isLocked(sel.id) ? furnGroups.get(sel.id) : undefined
  if (!g || !gizmoOn || view === 'walk' || view === 'cam' || stack) { if (gizmo.object) gizmo.detach(); return }
  gizmo.camera = camera
  gizmo.setMode(gizmoMode)
  gizmo.showX = gizmo.showZ = gizmoMode === 'translate'
  gizmo.showY = gizmoMode === 'rotate'
  gizmo.attach(g)
}
const normDeg = (d: number) => ((d % 360) + 360) % 360
function commitGizmo() {
  if (sel?.kind !== 'furniture') return
  const g = furnGroups.get(sel.id)
  if (!g) return
  commit(P.updateFurniture(plan, sel.id, { x: Math.round(g.position.x), y: Math.round(g.position.z), rot: normDeg(Math.round(-THREE.MathUtils.radToDeg(g.rotation.y))) }))
}

// 카메라를 끄는 중이면 아직 저장하지 않은 임시 카메라(camDraft)로 그린다
let camDraft: VCamera | null = null
let previewOn = true // 카메라를 골랐을 때 미리보기 창을 띄울지 (끄기는 카메라 삭제가 아니다)
let camIcons = true // 화면에 카메라 모양(몸통·시야·보는 점)을 그릴지
function updateCamHelpers() {
  disposeGroup(helpers)
  if (!CAMERA_ENABLED || !camIcons) return
  if (stack || view === 'cam' || view === 'walk') return // 걷기에서는 아이콘이 눈앞을 가리므로 숨긴다
  const accent = new THREE.Color(cssVar('--accent'))
  for (const c0 of project.cameras) {
    const c = camDraft && camDraft.id === c0.id ? camDraft : c0
    if (c.floorId !== project.currentFloorId) continue
    const on = sel?.kind === 'camera' && sel.id === c.id
    // 직교 카메라는 아주 멀리 있으니 방 가까이(6m)에 아이콘만 그린다
    const near = { ...c }
    const dx = c.pos.x - c.target.x, dy = c.pos.y - c.target.y, dh = c.pos.h - c.target.h, L = Math.hypot(dx, dy, dh)
    // 직교 카메라만 방 가까이로 당겨 그린다. 원근 카메라는 실제 자리에 그려야 미리보기와 아이콘이 같은 카메라로 보인다
    if (c.projection !== 'perspective' && L > 600) near.pos = { x: c.target.x + (dx / L) * 600, y: c.target.y + (dy / L) * 600, h: c.target.h + (dh / L) * 600 }
    const col = on ? accent : new THREE.Color(0x666666)
    if (c.projection === 'perspective') {
      const cam = threeCam(near, 0, aspectRatio(c.aspect))
      cam.far = 120; cam.updateProjectionMatrix()
      const h = new THREE.CameraHelper(cam)
      h.setColors(col, col, new THREE.Color(0x999999), col, new THREE.Color(0x999999))
      helpers.add(h)
    } else {
      // 직교 카메라는 시야 틀이 집보다 커서, 방향 화살표만 그린다
      const from = new THREE.Vector3(...toThree(near.pos)), to = new THREE.Vector3(...toThree(c.target))
      const dir = to.clone().sub(from).normalize()
      helpers.add(new THREE.ArrowHelper(dir, from, Math.min(from.distanceTo(to), 220), col.getHex(), 40, 26))
    }
    // 카메라 몸통: 눌러서 고르고, 끌어서 자리를 옮긴다
    const body = new THREE.Mesh(new THREE.BoxGeometry(44, 32, 32), new THREE.MeshBasicMaterial({ color: on ? accent : 0x555555 }))
    body.position.set(...toThree(near.pos))
    body.lookAt(...toThree(c.target))
    body.userData.camPick = { id: c.id, part: 'body' }
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(9, 12, 16, 16), new THREE.MeshBasicMaterial({ color: on ? accent : 0x333333 }))
    lens.rotation.x = Math.PI / 2; lens.position.z = 22
    lens.userData.camPick = { id: c.id, part: 'body' }
    body.add(lens)
    helpers.add(body)
    // 보는 점: 끌어서 카메라가 바라보는 곳을 바꾼다
    const ball = new THREE.Mesh(new THREE.SphereGeometry(on ? 12 : 9, 16, 10), new THREE.MeshBasicMaterial({ color: on ? accent : 0x777777 }))
    const hp = c.projection === 'perspective' ? aimHandle(c) : c.target // 원근 카메라는 방향 손잡이를 카메라 바로 앞에 둔다(멀리 있는 보는 점을 찾지 않아도 됨)
    ball.position.set(...toThree(hp))
    if (c.projection === 'perspective') {
      const axis = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...toThree(c.pos)), new THREE.Vector3(...toThree(hp))]), new THREE.LineBasicMaterial({ color: on ? accent : 0x777777 }))
      helpers.add(axis)
    }
    ball.userData.camPick = { id: c.id, part: 'target' }
    helpers.add(ball)
  }
}

/* ───── 편집 카메라와 보기 ───── */
const activeOrbit = () => (view === 'plan' ? orbitPlan : orbit3d)
function resize() {
  const w = viewEl.clientWidth, h = viewEl.clientHeight
  if (!w || !h) return
  renderer.setSize(w, h, false)
  persp.aspect = w / h
  persp.updateProjectionMatrix()
  const halfH = (ortho.top - ortho.bottom) / 2 || 400
  ortho.left = -halfH * (w / h); ortho.right = halfH * (w / h)
  ortho.updateProjectionMatrix()
}
new ResizeObserver(resize).observe(viewEl)

function viewBounds() {
  if (!stack) return P.planBounds(plan)
  const all = project.floors.map((f) => P.planBounds(f.plan))
  return { x0: Math.min(...all.map((b) => b.x0)), y0: Math.min(...all.map((b) => b.y0)), x1: Math.max(...all.map((b) => b.x1)), y1: Math.max(...all.map((b) => b.y1)) }
}
function fit() {
  const b = viewBounds()
  const cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2
  const size = Math.max(b.x1 - b.x0, b.y1 - b.y0, 300)
  const w = viewEl.clientWidth || 800, h = viewEl.clientHeight || 600
  if (view === 'plan') {
    const halfH = Math.max((b.y1 - b.y0) * 0.6, ((b.x1 - b.x0) * 0.6) / (w / h), 200)
    ortho.top = halfH; ortho.bottom = -halfH; ortho.left = -halfH * (w / h); ortho.right = halfH * (w / h)
    ortho.zoom = 1
    ortho.position.set(cx, 2000, cz); ortho.up.set(0, 0, -1); ortho.lookAt(cx, 0, cz); ortho.updateProjectionMatrix()
    orbitPlan.target.set(cx, 0, cz); orbitPlan.update()
  } else if (view === '3d') {
    const lift = stack ? project.floors.length * project.floorGap * 0.5 : 0
    persp.position.set(cx + size * 0.15, size * 0.95 + lift, cz + size * 1.05)
    orbit3d.target.set(cx, 60 + lift * 0.6, cz)
    orbit3d.update()
  }
}

let yaw = 0, pitch = 0
function setView(v: View) {
  if (v === view) return
  if (v !== 'cam') { commitPilot(); camView = null; pilot = null }
  view = v
  orbit3d.enabled = v === '3d'
  orbitPlan.enabled = v === 'plan'
  camera = v === 'plan' ? ortho : persp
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
    if (stack) { stack = false; rebuild() }
    if (tool !== 'select') setTool('select')
    const start = walkStart(plan)
    persp.position.set(start.x, EYE, start.y)
    floorH = 0
    yaw = Math.atan2(-(start.lookX - start.x), -(start.lookY - start.y))
    pitch = -0.08
    applyLook()
    for (const f of wallFades) { (f.mesh.material as THREE.MeshStandardMaterial).opacity = 1; f.mesh.visible = true }
  } else if (v !== 'cam') fit()
  // 걷기에서는 벽이 늘 불투명이라 투명 처리(정렬·혼합)를 꺼서 가볍게 한다. 다른 보기(벽이 흐려짐)에서는 다시 켠다
  setWallBlend(v !== 'walk')
  attachGizmo()
  updateCamHelpers()
  renderPanels()
}
function setWallBlend(on: boolean) {
  for (const f of wallFades) {
    const m = f.mesh.material as THREE.MeshStandardMaterial
    if (m.transparent === on) continue
    m.transparent = on; m.depthWrite = true; m.needsUpdate = true
  }
}
function applyLook() { persp.rotation.set(pitch, yaw, 0, 'YXZ') }
function blocked(x: number, z: number): boolean {
  for (const w of wallSolids) {
    const dx = x - w.cx, dz = z - w.cz
    const lx = w.c * dx + w.s * dz, lz = -w.s * dx + w.c * dz
    if (Math.abs(lx) < w.hw + 22 && Math.abs(lz) < w.hd + 22) return true
  }
  return false
}

// 가상 카메라로 보기: 편집 카메라는 그대로 두고, 화면만 그 카메라 시점 + 비율 틀로 그린다
function lookThrough(id: string) {
  const c = camById(id)
  if (!c) return
  if (c.floorId !== project.currentFloorId) { project = PR.selectFloor(project, c.floorId); syncPlan(); rebuild() }
  if (stack) { stack = false; rebuild() }
  commitPilot()
  camView = id
  pilot = cloneCam(c)
  setView('cam')
  view = 'cam'
  padEl.hidden = !PILOT_ENABLED
  frameEl.hidden = false
  ;($('rs-frame-name') as HTMLElement).textContent = `${c.name} · ${PRESETS[c.preset].label} · ${c.aspect}`
  renderPanels()
}

/* ───── 카메라 안에서 직접 조종 (카메라로 보기 상태) ───── */
// 조종 중인 카메라는 임시 사본(pilot)에서 바꾸고, 손을 뗄 때 한 번만 저장한다 (되돌리기 한 단계)
let pilot: VCamera | null = null
let pilotDirty = false
let pilotTimer = 0
const cloneCam = (c: VCamera): VCamera => ({ ...c, pos: { ...c.pos }, target: { ...c.target }, output: { ...c.output } })
function commitPilot() {
  clearTimeout(pilotTimer)
  if (!pilot || !pilotDirty) return
  pilotDirty = false
  commitProject(PR.upsertCamera(project, cloneCam(pilot)))
}
const commitPilotSoon = () => { clearTimeout(pilotTimer); pilotTimer = window.setTimeout(commitPilot, 450) }
// 보는 방향: 원근은 카메라 자리에서 보는 점 방향, 직교는 보는 점에서 카메라 방향
function angles(c: VCamera) {
  const persp3 = c.projection === 'perspective'
  const [ax, ay, ah] = persp3 ? [c.target.x - c.pos.x, c.target.y - c.pos.y, c.target.h - c.pos.h] : [c.pos.x - c.target.x, c.pos.y - c.target.y, c.pos.h - c.target.h]
  return { yaw: Math.atan2(ay, ax), pitch: Math.atan2(ah, Math.hypot(ax, ay)), dist: Math.hypot(ax, ay, ah) || 1 }
}
function setAngles(c: VCamera, yawA: number, pitchA: number) {
  const { dist } = angles(c)
  const dx = Math.cos(pitchA) * Math.cos(yawA) * dist, dy = Math.cos(pitchA) * Math.sin(yawA) * dist, dh = Math.sin(pitchA) * dist
  if (c.projection === 'perspective') c.target = { x: c.pos.x + dx, y: c.pos.y + dy, h: c.pos.h + dh }
  else c.pos = { x: c.target.x + dx, y: c.target.y + dy, h: c.target.h + dh }
}
// 끌기: 오른쪽으로 끌면 오른쪽을 보고, 위로 끌면 위를 본다. 직교 카메라는 보는 점을 중심으로 돈다
function pilotLook(dx: number, dy: number) {
  if (!pilot) return
  const a = angles(pilot)
  if (pilot.projection === 'perspective') setAngles(pilot, a.yaw + dx * 0.004, Math.max(-1.4, Math.min(1.4, a.pitch - dy * 0.004)))
  else setAngles(pilot, a.yaw - dx * 0.004, Math.max(0.09, Math.min(1.5706, a.pitch + dy * 0.004)))
  pilotDirty = true
}
// 확대·축소: 원근은 화각, 직교는 보이는 세로 길이
function pilotZoom(dir: number) {
  if (!pilot) return
  const k = dir > 0 ? 0.9 : 1 / 0.9
  if (pilot.projection === 'perspective') pilot.fovDeg = Math.round(Math.min(100, Math.max(20, pilot.fovDeg * k)))
  else pilot.orthoSpan = Math.round(Math.max(50, pilot.orthoSpan * k))
  pilotDirty = true
}
// 이동: W·S 앞뒤, A·D 옆, Q·E 높이. 카메라와 보는 점을 같이 옮긴다
function pilotStep(dt: number) {
  if (!pilot) return
  let f = 0, s = 0, u = 0
  if (keys.has('w') || keys.has('arrowup') || padHeld.has('f')) f += 1
  if (keys.has('s') || keys.has('arrowdown') || padHeld.has('b')) f -= 1
  if (keys.has('d') || keys.has('arrowright') || padHeld.has('r')) s += 1
  if (keys.has('a') || keys.has('arrowleft') || padHeld.has('l')) s -= 1
  if (keys.has('e')) u += 1
  if (keys.has('q')) u -= 1
  if (!f && !s && !u) return
  const fast = keys.has('shift') ? 2 : 1
  const speed = (pilot.projection === 'perspective' ? 150 : pilot.orthoSpan * 0.6) * dt * fast
  const yawA = Math.atan2(pilot.target.y - pilot.pos.y, pilot.target.x - pilot.pos.x)
  const fx = Math.cos(yawA), fy = Math.sin(yawA) // 앞(평면도)
  const rx = -fy, ry = fx // 오른쪽 (y가 아래인 평면도에서 앞을 시계 방향 90°)
  const mx = (fx * f + rx * s) * speed, my = (fy * f + ry * s) * speed, mh = u * speed
  pilot.pos = { x: pilot.pos.x + mx, y: pilot.pos.y + my, h: pilot.pos.h + mh }
  pilot.target = { x: pilot.target.x + mx, y: pilot.target.y + my, h: pilot.target.h + mh }
  pilotDirty = true
  commitPilotSoon()
}

/* ───── 찰칵: 지금 보이는 장면을 바로 이미지로 ───── */
let lastShot: { blob: Blob; name: string; url: string } | null = null
let chipTimer = 0
async function shoot() {
  if (!CAMERA_ENABLED || !SHUTTER_ENABLED) return
  if (stack) { toast('쌓아 보기에서는 찍을 수 없어요. 층을 골라주세요.'); return }
  let cam: VCamera
  if (view === 'cam' && pilot) cam = cloneCam(pilot)
  else {
    const preset: Preset = view === 'plan' ? 'top' : view === 'walk' ? 'fps' : 'interior'
    cam = makeCamera(preset, 'shot', '지금 화면', project.currentFloorId, P.planBounds(plan), '16:9')
    grabCurrentView(cam)
    cam.cutaway = view === 'walk' ? 'none' : 'auto'
    cam.output = { format: 'png', transparent: false, size: 'FHD' }
  }
  const flash = $('rs-flash')
  flash.hidden = false
  setTimeout(() => { flash.hidden = true }, 260)
  const btn = $('rs-shot') as HTMLButtonElement
  btn.disabled = true
  try {
    const { w, h } = outputSize(cam.output.size, cam.aspect)
    const fmt = cam.output.format
    const cv = await renderImage(cam, { format: fmt, transparent: fmt !== 'jpg' && cam.output.transparent }, w, h)
    const blob = await toBlob(cv, fmt === 'jpg' ? 'image/jpeg' : 'image/png')
    const d = new Date(), pad = (n: number) => String(n).padStart(2, '0')
    const stamp = `${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
    const name = fileName([project.name, floorName(cam.floorId), cam.name, stamp], fmt === 'jpg' ? 'jpg' : 'png')
    if (lastShot) URL.revokeObjectURL(lastShot.url)
    lastShot = { blob, name, url: URL.createObjectURL(blob) }
    ;($('rs-shotimg') as HTMLImageElement).src = lastShot.url
    $('rs-shotname').textContent = `${w}×${h}`
    const chip = $('rs-shotchip')
    chip.hidden = false
    clearTimeout(chipTimer)
    chipTimer = window.setTimeout(() => { chip.hidden = true }, 9000)
    await saveFile(blob, name)
  } catch (e) {
    toast((e as Error).message || '찍지 못했어요.')
  } finally {
    btn.disabled = false
  }
}

/* ───── 입력 ───── */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2()
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
function setRay(e: PointerEvent | MouseEvent) {
  const r = renderer.domElement.getBoundingClientRect()
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
  ray.setFromCamera(ndc, camera)
}
function pick(e: PointerEvent): Ref | null {
  setRay(e)
  for (const h of ray.intersectObjects(world.children, true)) {
    const ref = h.object.userData.ref as Ref | undefined
    if (!ref || !h.object.visible) continue
    const mat = (h.object as THREE.Mesh).material as THREE.MeshStandardMaterial
    if (ref.kind !== 'furniture' && mat.transparent && mat.opacity < 0.5) continue
    return ref
  }
  return null
}
function groundPoint(e: PointerEvent | MouseEvent): Vec | null {
  setRay(e)
  const v = new THREE.Vector3()
  return ray.ray.intersectPlane(ground, v) ? { x: v.x, y: v.z } : null
}
function wallSnap(p: Vec): Vec {
  for (const w of plan.walls) for (const q of [w.a, w.b]) if (P.dist(p, q) < 25) return { ...q }
  let s = P.snapVec(p, GRID)
  if (wallStart) {
    const dx = s.x - wallStart.x, dy = s.y - wallStart.y
    if (Math.abs(dy) < Math.abs(dx) * 0.14) s = { x: s.x, y: wallStart.y }
    else if (Math.abs(dx) < Math.abs(dy) * 0.14) s = { x: wallStart.x, y: s.y }
  }
  return s
}
const preview = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x2c6b58, transparent: true, opacity: 0.45, depthWrite: false }))
preview.visible = false
scene.add(preview)
const dot = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 2, 20), new THREE.MeshBasicMaterial({ color: 0x2c6b58 }))
dot.visible = false
scene.add(dot)
function showWallPreview(p: Vec | null, e?: PointerEvent) {
  const col = new THREE.Color(cssVar('--accent'))
  ;(preview.material as THREE.MeshBasicMaterial).color = col
  ;(dot.material as THREE.MeshBasicMaterial).color = col
  if (!p) { preview.visible = dot.visible = false; measureEl.hidden = true; return }
  dot.visible = true
  dot.position.set(p.x, 1, p.y)
  if (!wallStart) { preview.visible = false; measureEl.hidden = true; return }
  const len = P.dist(wallStart, p)
  preview.visible = len > 1
  preview.scale.set(Math.max(len, 1), P.WALL_HEIGHT, P.WALL_THICKNESS)
  preview.position.set((wallStart.x + p.x) / 2, P.WALL_HEIGHT / 2, (wallStart.y + p.y) / 2)
  preview.rotation.y = -Math.atan2(p.y - wallStart.y, p.x - wallStart.x)
  if (e) {
    const r = viewEl.getBoundingClientRect()
    measureEl.hidden = false
    measureEl.style.left = `${e.clientX - r.left}px`
    measureEl.style.top = `${e.clientY - r.top}px`
    measureEl.textContent = `${Math.round(len)} cm`
  }
}

let down: { x: number; y: number } | null = null
let drag: { id: string; ox: number; oy: number; moved: boolean } | null = null
let look: { x: number; y: number } | null = null
let camDrag: { id: string; part: 'body' | 'target'; start: VCamera; moved: boolean } | null = null
// 오른쪽 버튼 끌기: 고른 카메라를 마우스로 돌리거나(Shift: 옮기기). 오른쪽 패널의 숫자 입력은 그대로 쓴다
let camRight: { id: string; start: VCamera; x0: number; y0: number; slide: boolean; pitch: boolean; g0: Vec | null; a0: number | null; moved: boolean } | null = null
function pointAtHeight(e: PointerEvent, h: number): Vec | null {
  setRay(e)
  const v = new THREE.Vector3()
  return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -h), v) ? { x: v.x, y: v.z } : null
}
// 끈 위치로 카메라 계산: 원근 카메라 몸통은 그 자리로, 직교 카메라 몸통은 보는 점을 중심으로 돈다. 보는 점을 끌면 직교 카메라는 통째로 옮겨진다
function draggedCamera(c: VCamera, part: 'body' | 'target', g: Vec): VCamera {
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
const editable = () => !stack && view !== 'cam'

viewEl.addEventListener('pointerdown', (e) => {
  if (e.target !== renderer.domElement) return
  down = { x: e.clientX, y: e.clientY }
  if (view === 'walk' && !coarse) {
    // 데스크톱: 한 번 누르면 마우스가 잠기고(누르고 있지 않아도) 움직임만으로 시점이 돌아간다. 잠긴 뒤 클릭은 상호작용
    e.stopPropagation() // 궤도 조작·기즈모가 같은 눌림을 가로채지 않게
    if (!mouseLocked()) lockMouse()
    else if (e.button === 0) interact()
    return
  }
  if (view === 'walk' || (view === 'cam' && PILOT_ENABLED)) { look = { x: e.clientX, y: e.clientY }; renderer.domElement.setPointerCapture(e.pointerId); return }
  if (e.button === 2 && editable() && (view === '3d' || view === 'plan') && sel?.kind === 'camera') {
    const c = camById(sel.id)
    if (c && c.projection === 'perspective' && c.floorId === project.currentFloorId) {
      e.preventDefault(); e.stopPropagation() // 오른쪽 끌기는 화면 이동 대신 카메라를 돌린다
      const g0 = pointAtHeight(e, c.pos.h)
      camRight = { id: c.id, start: c, x0: e.clientX, y0: e.clientY, slide: e.shiftKey, pitch: e.altKey && !e.shiftKey, g0, a0: g0 ? Math.atan2(g0.y - c.pos.y, g0.x - c.pos.x) : null, moved: false }
      activeOrbit().enabled = false
      renderer.domElement.setPointerCapture(e.pointerId)
      return
    }
  }
  if (!editable() || tool !== 'select' || e.button !== 0 || gizmo.axis !== null || gizmo.dragging) return
  setRay(e)
  const ch = ray.intersectObjects(helpers.children, true).find((h) => h.object.userData.camPick)
  if (ch) {
    const { id, part } = ch.object.userData.camPick as { id: string; part: 'body' | 'target' }
    const c = camById(id)
    if (!c) return
    if (!(sel?.kind === 'camera' && sel.id === id)) select({ kind: 'camera', id })
    camDrag = { id, part, start: c, moved: false }
    activeOrbit().enabled = false
    renderer.domElement.setPointerCapture(e.pointerId)
    return
  }
  const ref = pick(e)
  if (ref?.kind === 'furniture') {
    const f = plan.furniture.find((q) => q.id === ref.id)
    const g = groundPoint(e)
    if (!f || !g) return
    if (sel?.kind !== 'furniture' || sel.id !== f.id) select(ref as NonNullable<Sel>)
    if (isLocked(f.id)) { toast('잠긴 가구예요. 오른쪽 속성에서 잠금을 풀면 옮길 수 있어요.'); return }
    drag = { id: f.id, ox: f.x - g.x, oy: f.y - g.y, moved: false }
    activeOrbit().enabled = false
    renderer.domElement.setPointerCapture(e.pointerId)
  }
}, { capture: true })

viewEl.addEventListener('pointermove', (e) => {
  if (view === 'cam') {
    if (PILOT_ENABLED && look) { pilotLook(e.clientX - look.x, e.clientY - look.y); look = { x: e.clientX, y: e.clientY } }
    return
  }
  if (view === 'walk') {
    if (mouseLocked()) {
      // 브라우저가 가끔 보내는 비정상적으로 큰 한 번의 움직임(튐)은 무시한다
      const mx = Math.abs(e.movementX) > 250 ? 0 : e.movementX, my = Math.abs(e.movementY) > 250 ? 0 : e.movementY
      lookDX += mx; lookDY += my // 프레임마다 나눠서 반영한다(walkStep) — 마우스 이벤트가 고르지 않아도 화면이 부드럽게 돈다
      return
    }
    if (look) {
      yaw -= (e.clientX - look.x) * 0.005
      pitch = Math.max(-1.2, Math.min(1.2, pitch - (e.clientY - look.y) * 0.005))
      look = { x: e.clientX, y: e.clientY }
      applyLook()
    }
    return
  }
  if (camRight) {
    const r = camRight
    const dx = e.clientX - r.x0, dy = e.clientY - r.y0
    if (!r.moved && Math.hypot(dx, dy) < 3) return
    r.moved = true
    if (r.slide) {
      const g = pointAtHeight(e, r.start.pos.h)
      if (g && r.g0) camDraft = slideCamera(r.start, g.x - r.g0.x, g.y - r.g0.y)
    } else if (r.pitch) camDraft = turnCameraBy(r.start, 0, -dy * 0.004) // Alt: 위아래만
    else {
      // 커서가 카메라 둘레를 돈 각도만큼 시선이 따라간다 — 화면에서 보이는 방향 그대로 (위에서 보든 비스듬히 보든)
      const g = pointAtHeight(e, r.start.pos.h)
      if (g && r.a0 !== null && Math.hypot(g.x - r.start.pos.x, g.y - r.start.pos.y) > 15) camDraft = turnCameraBy(r.start, angleDelta(r.a0, Math.atan2(g.y - r.start.pos.y, g.x - r.start.pos.x)), 0)
    }
    updateCamHelpers()
    return
  }
  if (camDrag) {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 3) camDrag.moved = true
    if (!camDrag.moved) return
    const c = camDrag.start
    const L = Math.hypot(c.pos.x - c.target.x, c.pos.y - c.target.y, c.pos.h - c.target.h)
    if (camDrag.part === 'target' && c.projection === 'perspective') {
      // 방향 손잡이를 끌면 카메라가 그쪽을 바라본다(자리·시선 길이·위아래는 그대로)
      const hp = aimHandle(c)
      const g = pointAtHeight(e, hp.h)
      if (g && Math.hypot(g.x - c.pos.x, g.y - c.pos.y) > 10) { camDraft = aimYaw(c, Math.atan2(g.y - c.pos.y, g.x - c.pos.x)); updateCamHelpers() }
      return
    }
    const h = camDrag.part === 'target' ? c.target.h : c.projection === 'orthographic' && L > 600 ? c.target.h + ((c.pos.h - c.target.h) / L) * 600 : c.pos.h
    const g = pointAtHeight(e, h)
    if (!g) return
    camDraft = draggedCamera(c, camDrag.part, g)
    updateCamHelpers()
    return
  }
  if (drag) {
    const g = groundPoint(e), grp = furnGroups.get(drag.id)
    if (!g || !grp) return
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 3) drag.moved = true
    if (!drag.moved) return
    grp.position.x = P.snapTo(g.x + drag.ox, MOVE_SNAP)
    grp.position.z = P.snapTo(g.y + drag.oy, MOVE_SNAP)
    return
  }
  if (tool === 'wall' && editable()) { const g = groundPoint(e); showWallPreview(g && wallSnap(g), e) }
})

viewEl.addEventListener('contextmenu', (e) => { if (sel?.kind === 'camera' && (view === '3d' || view === 'plan')) e.preventDefault() })
viewEl.addEventListener('pointerup', (e) => {
  const wasClick = !!down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6
  down = null; look = null
  if (view === 'cam') { commitPilot(); return }
  if (camRight) {
    const r = camRight, draft = camDraft
    camRight = null; camDraft = null
    activeOrbit().enabled = view !== 'walk'
    if (r.moved && draft) { commitProject(PR.upsertCamera(project, draft)); toast(r.slide ? '카메라를 옮겼어요.' : '카메라를 돌렸어요.') } else updateCamHelpers()
    return
  }
  if (camDrag) {
    const d = camDrag
    camDrag = null
    activeOrbit().enabled = view !== 'walk'
    const draft = camDraft
    camDraft = null
    if (d.moved && draft) {
      // 직교 카메라를 돌렸으면 바뀐 방향에서 집이 꽉 차게 찍는 범위를 다시 맞춘다
      const fl = project.floors.find((f) => f.id === draft.floorId)
      const fixed = draft.projection === 'orthographic' && d.part === 'body' && fl ? { ...draft, orthoSpan: fitOrthoSpan(draft, P.planBounds(fl.plan)) } : draft
      commitProject(PR.upsertCamera(project, fixed))
      toast(d.part === 'body' ? '카메라 자리를 옮겼어요.' : '카메라가 보는 곳을 바꿨어요.')
    }
    else updateCamHelpers()
    return
  }
  if (drag) {
    const d = drag
    drag = null
    activeOrbit().enabled = view !== 'walk'
    const grp = furnGroups.get(d.id)
    if (d.moved && grp) commit(P.updateFurniture(plan, d.id, { x: Math.round(grp.position.x), y: Math.round(grp.position.z) }))
    return
  }
  if (!wasClick || e.target !== renderer.domElement || !editable() || view === 'walk' || gizmo.dragging) return
  onClick(e)
})

function onClick(e: PointerEvent) {
  if (tool === 'wall') {
    const g = groundPoint(e)
    if (!g) return
    const p = wallSnap(g)
    if (!wallStart) { wallStart = p; showWallPreview(p, e); renderHint(); return }
    if (P.dist(wallStart, p) < P.MIN_WALL) { endWall(); return }
    const next = P.addWall(plan, wallStart, p)
    commit(next)
    const closed = plan.walls.some((w) => w !== next.walls[next.walls.length - 1] && (P.dist(w.a, p) < 1 || P.dist(w.b, p) < 1))
    wallStart = closed ? null : p
    if (closed) { toast('벽이 이어졌어요.'); showWallPreview(null) }
    renderHint()
    return
  }
  if (tool === 'door' || tool === 'window') {
    const g = groundPoint(e)
    if (!g) return
    const near = P.nearestWall(plan, g, 60)
    if (!near) { toast('벽 가까이를 눌러주세요.'); return }
    const next = P.addOpening(plan, near.wall.id, near.t, tool)
    if (next === plan) { toast('다른 문·창문과 겹쳐서 넣을 수 없어요.'); return }
    commit(next)
    select({ kind: 'opening', id: next.openings[next.openings.length - 1].id })
    return
  }
  const ref = pick(e)
  select(ref && ref.kind !== 'floor' ? (ref as NonNullable<Sel>) : null)
}
function endWall() { wallStart = null; showWallPreview(null); renderHint() }
function setTool(t: Tool) {
  tool = t
  if (t !== 'wall') endWall()
  if (t !== 'select') select(null)
  renderHint()
  viewEl.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === t)))
}
function renderHint() {
  if (view === 'walk') { hintEl.textContent = coarse ? '화면을 끌어 둘러보고, ▲▼ 앞뒤 · ◀▶ 옆으로 걸어요. 오르는 계단은 위층, 옆 내려가는 계단은 아래층.' : (mouseLocked() ? 'W A S D 걷기 · 마우스로 둘러보기 · F 또는 클릭 상호작용 · G 전체화면 · Esc 마우스 풀기' : '화면을 클릭하면 마우스로 둘러봐요 · W A S D 걷기 · F 상호작용 · G 전체화면 · P 프레임 표시 · Shift 빨리'); return }
  if (view === 'cam' && !PILOT_ENABLED) { hintEl.textContent = '카메라 시점이에요. 밝은 틀 안이 내보내기에 찍혀요. 위의 3D를 누르면 편집으로 돌아가요.'; return }
  if (view === 'cam') { hintEl.textContent = coarse ? '끌어서 둘러보고 화살표로 움직여요. −/+ 로 확대, 동그란 버튼으로 찰칵.' : '끌어서 둘러보고 W A S D로 이동, Q·E 높이, 휠로 확대. Space나 동그란 버튼으로 찰칵.'; return }
  if (stack) { hintEl.textContent = '모든 층을 쌓아서 보는 중이에요(보기 전용). 층 탭을 누르면 그 층 편집으로 돌아가요.'; return }
  const hints: Record<Tool, string> = {
    select: sel?.kind === 'camera' && camById(sel.id)?.projection === 'perspective' ? '카메라 고른 상태: 앞의 동그란 점을 끌거나 오른쪽 버튼으로 끌면 그쪽을 바라봐요 · Alt+오른쪽 끌기: 위아래 · Shift+오른쪽 끌기: 옮기기' : view === 'plan' ? '가구를 눌러 고르고 끌어서 옮겨요. 빈 곳을 끌면 화면이 움직여요.' : '가구를 끌어 옮기고, 빈 곳을 끌면 화면이 돌아가요.',
    wall: wallStart ? '다음 점을 눌러 벽을 만들어요. Esc로 끝내요.' : '바닥을 눌러 벽 시작점을 찍어요.',
    door: '문을 넣을 벽을 눌러요.',
    window: '창문을 넣을 벽을 눌러요.',
  }
  hintEl.textContent = hints[tool]
}

/* ───── 걷기 ───── */
const keys = new Set<string>(), padHeld = new Set<string>()
padEl.addEventListener('pointerdown', (e) => {
  const m = (e.target as HTMLElement).closest<HTMLElement>('[data-move]')?.dataset.move
  if (m) { padHeld.add(m); (e.target as HTMLElement).setPointerCapture(e.pointerId) }
})
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) padEl.addEventListener(ev, (e) => {
  const m = (e.target as HTMLElement).closest<HTMLElement>('[data-move]')?.dataset.move
  if (m) padHeld.delete(m)
})
function walkStep(dt: number) {
  applyMouseLook(dt)
  let f = 0, s = 0
  // 이동은 W A S D(와 화면 버튼)만. 방향키는 시점: ← → 고개 돌리기, ↑ ↓ 위아래 보기. Q·E도 고개 돌리기
  if (keys.has('w') || padHeld.has('f')) f += 1
  if (keys.has('s') || padHeld.has('b')) f -= 1
  if (keys.has('d') || padHeld.has('r')) s += 1
  if (keys.has('a') || padHeld.has('l')) s -= 1
  if (keys.has('q') || keys.has('arrowleft')) yaw += dt * 1.8
  if (keys.has('e') || keys.has('arrowright')) yaw -= dt * 1.8
  if (keys.has('arrowup')) pitch = Math.min(1.2, pitch + dt * 1.2)
  if (keys.has('arrowdown')) pitch = Math.max(-1.2, pitch - dt * 1.2)
  applyLook()
  if (!f && !s) return
  if (seated) standUp()
  // 걷기 속도 초속 2.2m (예전 1.5m는 느렸다). Shift를 누르고 있으면 두 배로 달린다
  const speed = WALK_SPEED * (keys.has('shift') ? 2 : 1) * (floorH !== 0 ? 0.55 : 1) * dt, fx = -Math.sin(yaw), fz = -Math.cos(yaw)
  const dx = (fx * f - fz * s) * speed, dz = (fz * f + fx * s) * speed
  const p = persp.position
  if (!blocked(p.x + dx, p.z) && canStep(p.x + dx, p.z)) p.x += dx
  if (!blocked(p.x, p.z + dz) && canStep(p.x, p.z + dz)) p.z += dz
}

/* ───── 걷기: 마우스 잠금 · 전체화면 · 가구 상호작용 ───── */
const mouseLocked = () => document.pointerLockElement === renderer.domElement
function lockMouse() {
  if (coarse || mouseLocked()) return
  try { const r = (renderer.domElement.requestPointerLock as (o?: { unadjustedMovement?: boolean }) => unknown).call(renderer.domElement, { unadjustedMovement: true }) as unknown; if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(() => { lockPlain() }) } catch { /* 지원하지 않으면 끌기로 둘러본다 */ }
}
// 일부 환경은 가속 없는 원본 마우스 입력(unadjustedMovement)을 지원하지 않는다: 보통 잠금으로 다시 시도
function lockPlain() {
  try { const r = renderer.domElement.requestPointerLock() as unknown; if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(() => toast('이 화면에서는 마우스 잠금을 쓸 수 없어요. 끌어서 둘러보세요.')) } catch { /* 끌기로 둘러본다 */ }
}
function toggleFullscreen() {
  if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return }
  // 사용자 동작 안에서 둘 다 요청한다
  try { viewEl.requestFullscreen().catch(() => toast('이 화면에서는 전체화면을 쓸 수 없어요.')) } catch { /* 지원하지 않음 */ }
  lockMouse()
}
function leaveImmersive() {
  if (mouseLocked()) document.exitPointerLock()
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  if (seated) standUp()
}
fsEl.addEventListener('click', toggleFullscreen)
$('rs-cammgr')?.addEventListener('click', () => openCamManager(camMgrCtx))
$('rs-previewon')?.addEventListener('change', (e) => setPreview((e.target as HTMLInputElement).checked, false))
$('rs-preview-x').addEventListener('click', () => setPreview(false))
$('rs-camicons')?.addEventListener('change', (e) => setCamIcons((e.target as HTMLInputElement).checked))
document.addEventListener('pointerlockchange', () => { lookDX = 0; lookDY = 0; if (view === 'walk') renderHint() })
document.addEventListener('fullscreenchange', () => { fsEl.textContent = document.fullscreenElement ? '전체화면 끝내기 (G)' : '전체화면 (G)' })

// 앉기·눕기: 서 있던 자리와 시선을 기억해 두고, 걷는 키를 누르면 그 자리로 일어난다
let lookDX = 0, lookDY = 0 // 아직 반영하지 않은 마우스 움직임(픽셀)
const LOOK_SENS = 0.0022, LOOK_TAU = 0.025 // 감도(라디안/픽셀), 부드럽게 따라가는 시간(초)
function applyMouseLook(dt: number) {
  if (!lookDX && !lookDY) return
  const k = 1 - Math.exp(-dt / LOOK_TAU)
  const dx = Math.abs(lookDX) < 0.05 ? lookDX : lookDX * k, dy = Math.abs(lookDY) < 0.05 ? lookDY : lookDY * k
  lookDX -= dx; lookDY -= dy
  yaw -= dx * LOOK_SENS
  pitch = Math.max(-1.2, Math.min(1.2, pitch - dy * LOOK_SENS))
}
let seated: { x: number; z: number; yaw: number; pitch: number; eye: number } | null = null
function standUp() {
  if (!seated) return
  persp.position.x = seated.x; persp.position.z = seated.z
  yaw = seated.yaw; pitch = seated.pitch; seated = null
  applyLook()
}
const SEAT: Record<string, { top: number; lie?: boolean }> = { chair: { top: 45 }, stool: { top: 72 }, ottoman: { top: 45 }, sofa: { top: 42 }, bed: { top: 52, lie: true } }
const aim = new THREE.Raycaster()
const REACH = 260 // cm
function aimedFurniture() {
  aim.setFromCamera(new THREE.Vector2(0, 0), persp)
  aim.far = REACH
  const hit = aim.intersectObjects(world.children, true).find((h) => (h.object as THREE.Mesh).isMesh && (h.object.userData.ref as Ref | undefined))
  const ref = hit?.object.userData.ref as Ref | undefined
  if (!hit || ref?.kind !== 'furniture') return null
  const f = plan.furniture.find((q) => q.id === ref.id)
  const g = furnGroups.get(ref.id)
  return f && g ? { f, g } : null
}
function setEmissive(g: THREE.Object3D, match: (m: THREE.MeshStandardMaterial) => boolean, hex: number, on: boolean, power: number) {
  g.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
    if (!m || !(o as THREE.Mesh).isMesh || !match(m)) return
    m.emissive.setHex(on ? hex : 0x000000); m.emissiveIntensity = on ? power : 0
  })
}
type Action = { label: string; run: () => void }
function actionFor(f: Plan['furniture'][number], g: THREE.Group): Action | null {
  if (f.type === 'pendant') {
    const on = !!g.userData.on
    return { label: on ? '조명 끄기' : '조명 켜기', run: () => {
      const next = !on
      g.userData.on = next
      setEmissive(g, () => true, 0xffd08a, next, 0.45)
      let light = g.userData.light as THREE.PointLight | undefined
      if (!light) { light = new THREE.PointLight(0xffd9a0, 0, 700, 0); light.position.set(0, 150, 0); g.add(light); g.userData.light = light }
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
    if (seated) return { label: '일어나기', run: standUp }
    return { label: seat.lie ? '눕기' : '앉기', run: () => {
      if (floorH !== 0) return
      const p = persp.position, a = THREE.MathUtils.degToRad(f.rot), c = Math.cos(a), s = Math.sin(a)
      const dx = p.x - f.x, dz = p.z - f.y
      let lx = c * dx + s * dz
      const lim = Math.max(0, f.w / 2 - (seat.lie ? 45 : 30))
      lx = Math.max(-lim, Math.min(lim, lx))
      const lz = seat.lie ? -f.d * 0.2 : f.type === 'sofa' ? 5 : 0
      const top = seat.top * (f.h / (furnitureTypeV2(f.type)?.h ?? f.h))
      seated = { x: p.x, z: p.z, yaw, pitch, eye: top + (seat.lie ? 28 : 72) }
      p.x = f.x + c * lx - s * lz; p.z = f.y + s * lx + c * lz
      yaw = Math.PI - a; pitch = seat.lie ? 1.0 : -0.05
      applyLook()
    } }
  }
  return null
}
function interact() {
  if (view !== 'walk') return
  if (seated) { standUp(); return }
  const t = aimedFurniture()
  const act = t && actionFor(t.f, t.g)
  if (act) { act.run(); lastAim = '' }
}
let lastAim = '', aimTick = 0
function updateAim() {
  if (view !== 'walk' || coarse) return
  if (++aimTick % 5) return
  const t = seated ? null : aimedFurniture()
  const act = seated ? { label: '일어나기', run: standUp } : t && actionFor(t.f, t.g)
  const txt = seated ? '[F] 일어나기' : t ? `${furnitureTypeV2(t.f.type)?.name ?? t.f.type}${act ? ` · [F] ${act.label}` : ''}` : ''
  if (txt === lastAim) return
  lastAim = txt
  targetEl.textContent = txt
  targetEl.hidden = !txt
}

// 계단: 오르는 계단(stairs)에 서면 오른 만큼 눈높이가 오르고, 옆의 내려가는 계단(stairsdown)에서는 내려간다.
// 약 5단(95cm)을 오르내리면 화면이 어두워지며 다음 층으로 간다. 계단은 층마다 같은 자리라 끝까지 가면
// 머리가 벽 위로 나오거나 바닥 밑으로 들어가므로 중간에서 넘어간다.
//  - 올라가면: 위층 "내려가는 계단" 앞에 그 계단을 등지고 선다 (방금 그 계단으로 올라온 것처럼)
//  - 내려가면: 아래층 "오르는 계단" 앞에 그 계단을 등지고 선다 (방금 그 계단으로 내려온 것처럼)
let floorH = 0, arriveFade = 0
const STAIR_SWITCH = 95
const stairOf = (pl: typeof plan, type = 'stairs') => pl.furniture.find((f) => f.type === type)
function groundAt(x: number, z: number): number {
  for (const f of plan.furniture) {
    if (f.type !== 'stairs' && f.type !== 'stairsdown') continue
    const a = THREE.MathUtils.degToRad(f.rot), c = Math.cos(a), sn = Math.sin(a), dx = x - f.x, dy = z - f.y
    const lx = c * dx + sn * dy, lz = -sn * dx + c * dy // 계단 기준: 앞(+z)이 바닥 높이, 뒤(-z)로 갈수록 오르거나 내려간다
    if (Math.abs(lx) < 46 && Math.abs(lz) < 133) return Math.max(0, Math.min(1, (130 - lz) / 260)) * 250 * (f.type === 'stairs' ? 1 : -1)
  }
  return 0
}
const floorAt = (d: number) => project.floors[project.floors.findIndex((f) => f.id === project.currentFloorId) + d]?.id
// 옆에서 계단 중간으로 올라타거나 구멍으로 떨어지기 막기. 위층·아래층이 없으면 넘어갈 높이 앞에서 멈춘다
function canStep(x: number, z: number) {
  const g = groundAt(x, z)
  if (Math.abs(g - floorH) > 30) return false
  if (g >= STAIR_SWITCH && !floorAt(1)) return false
  if (g <= -STAIR_SWITCH && !floorAt(-1)) return false
  return true
}
// 이 층 계단 바로 앞(70cm)에 계단을 등지고 선다. 그 계단이 없으면 오르는 계단, 그것도 없으면 현관
function placeAtStairs(type = 'stairs') {
  const f = stairOf(plan, type) ?? stairOf(plan)
  floorH = 0
  if (f) {
    const a = THREE.MathUtils.degToRad(f.rot), c = Math.cos(a), sn = Math.sin(a), lz = 133 + 70
    const x = f.x - sn * lz, z = f.y + c * lz
    if (!blocked(x, z)) { persp.position.set(x, EYE, z); yaw = arrivalYaw(wallSolids, x, z, Math.atan2(sn, -c)); pitch = -0.08; applyLook(); return }
  }
  const start = walkStart(plan)
  persp.position.set(start.x, EYE, start.y)
  yaw = arrivalYaw(wallSolids, start.x, start.y, Math.atan2(-(start.lookX - start.x), -(start.lookY - start.y))); pitch = -0.08; applyLook()
}
function stairStep(dt: number) {
  const p = persp.position
  floorH = groundAt(p.x, p.z)
  p.y += ((seated ? seated.eye : EYE) + floorH - p.y) * Math.min(1, dt * 12)
  const up = floorAt(1), down = floorAt(-1)
  if (up && floorH >= STAIR_SWITCH) { switchFloor(up); placeAtStairs('stairsdown'); arriveFade = 1 }
  else if (down && floorH <= -STAIR_SWITCH) { switchFloor(down); placeAtStairs('stairs'); arriveFade = 1 }
  arriveFade = Math.max(0, arriveFade - dt * 2.2)
  const near = (h: number) => Math.max(0, Math.min(1, (h - 35) / (STAIR_SWITCH - 35)))
  const climb = Math.max(up ? near(floorH) : 0, down ? near(-floorH) : 0)
  fadeEl.style.opacity = String(Math.max(climb, arriveFade) * 0.9)
}

// 걷기 모드: 문에서 1.3m 안이면 열고, 멀어지면 닫는다. 내가 있는 반대쪽으로 열린다. 다른 보기에서는 닫혀 있다
function updateDoors(dt: number): boolean {
  const p = persp.position
  let moved = false
  for (const d of doorLeaves) {
    const near = view === 'walk' && Math.hypot(p.x - d.cx, p.z - d.cz) < DOOR_OPEN_DIST
    if (near && d.open < 0.02) d.swing = (p.x - d.cx) * d.nx + (p.z - d.cz) * d.nz >= 0 ? 1 : -1 // 열리기 시작할 때 방향을 정한다
    const target = near ? 1 : 0
    const step = view === 'walk' ? dt * 2.2 : 1 // 걷기가 아니면 바로 닫는다
    const before = d.open
    d.open += Math.max(-step, Math.min(step, target - d.open))
    if (d.open !== before) moved = true
    const eased = d.open * d.open * (3 - 2 * d.open) // 부드럽게 시작하고 멈춘다
    d.pivot.rotation.y = d.base + d.swing * eased * DOOR_OPEN_ANGLE
  }
  return moved
}

/* ───── 패널 ───── */
const wallNo = (id: string) => plan.walls.findIndex((w) => w.id === id) + 1

{
  const cats: Category[] = ['furniture', 'appliance', 'lighting', 'decor', 'architecture']
  $('rs-cat').innerHTML = cats.map((c) => `<h3>${CATEGORY_NAME[c]}</h3>` + CATALOG_V2.filter((t) => t.category === c).map((t) => `<button data-add="${t.id}" title="${t.name} 넣기"><b>${t.name}</b><span>${t.w}×${t.d}</span></button>`).join('')).join('')
  if (CAMERA_ENABLED) $('rs-presets').innerHTML = PRESET_ORDER.map((p) => `<button data-newcam="${p}">+ ${PRESETS[p].label}</button>`).join('') + `<button data-newcam="current">+ 현재 시점</button>`
}

function renderFloors() {
  const tabs = project.floors.map((f) => `<button data-floor="${f.id}" aria-pressed="${!stack && f.id === project.currentFloorId}">${esc(f.name)}</button>`).join('')
  $('rs-floors').innerHTML = tabs + `<span class="sep"></span><button data-act="addfloor" title="층 추가">+</button><button data-act="stack" aria-pressed="${stack}" title="모든 층 쌓아 보기">쌓아 보기</button>`
  const n = project.floors.length
  $('rs-floorlist').innerHTML = [...project.floors].reverse().map((f) => {
    const i = project.floors.indexOf(f)
    return `<li><button data-floor="${f.id}" aria-current="${f.id === project.currentFloorId}" title="바닥 높이 ${PR.floorElevation(project, f.id)}cm">${esc(f.name)}<span>가구 ${f.plan.furniture.length}</span></button>` +
      `<button class="mini" data-floorup="${f.id}" ${i === n - 1 ? 'disabled' : ''} title="위로">↑</button><button class="mini" data-floordown="${f.id}" ${i === 0 ? 'disabled' : ''} title="아래로">↓</button>` +
      `<button class="mini" data-floordup="${f.id}" title="복제">⧉</button><button class="mini" data-floordel="${f.id}" ${n <= 1 ? 'disabled' : ''} title="삭제">✕</button></li>`
  }).join('')
}
function renderCams() {
  if (!CAMERA_ENABLED) return
  const cur = (id: string) => String(sel?.kind === 'camera' && sel.id === id)
  $('rs-camlist').innerHTML = project.cameras.length
    ? project.cameras.map((c) => `<li><button data-pick="camera:${c.id}" aria-current="${cur(c.id)}">${esc(c.name)}<span class="tag">${floorName(c.floorId)} · ${PRESETS[c.preset].label}</span></button></li>`).join('')
    : '<li class="rs-note">위 버튼으로 촬영용 카메라를 만들어요.</li>'
}
function renderTree() {
  const cur = (k: string, id: string) => (sel?.kind === k && sel.id === id ? 'true' : 'false')
  const furn = (plan.furniture as FurnitureV2[]).map((f) => `<li><button data-pick="furniture:${f.id}" aria-current="${cur('furniture', f.id)}" class="${isVisible(f) ? '' : 'dim'}">${esc(fname(f))}${f.locked ? ' 🔒' : ''}<span>${isVisible(f) ? `${f.w}×${f.d}` : '숨김'}</span></button></li>`).join('')
  const walls = plan.walls.map((w, i) => `<li><button data-pick="wall:${w.id}" aria-current="${cur('wall', w.id)}">벽 ${i + 1}<span>${Math.round(P.wallLength(w))} cm</span></button></li>`).join('')
  const ops = plan.openings.map((o) => `<li><button data-pick="opening:${o.id}" aria-current="${cur('opening', o.id)}">${o.kind === 'door' ? '문' : '창문'} · 벽 ${wallNo(o.wallId)}<span>${o.width} cm</span></button></li>`).join('')
  $('rs-tree').innerHTML = `<li class="grp">가구 ${plan.furniture.length}</li>${furn || '<li class="rs-note">가구 넣기에서 골라 넣어요.</li>'}<li class="grp">벽 ${plan.walls.length}</li>${walls}<li class="grp">문 · 창문 ${plan.openings.length}</li>${ops}`
}


function renderInspector() {
  const el = $('rs-right')
  const cur = sel && findSel(sel)
  if (sel?.kind === 'camera' && cur) {
    const c = cur as VCamera
    el.innerHTML = `<section class="rs-sec">
      <h2>카메라</h2><p class="rs-title">${esc(c.name)}</p><p class="rs-sub">${PRESETS[c.preset].label} · ${floorName(c.floorId)} · 단위 cm</p>
      <div class="rs-fields">
        <div class="rs-field wide"><label for="c-name">이름</label><input type="text" id="c-name" value="${esc(c.name)}" /></div>
        <div class="rs-field"><label for="c-proj">투영</label><select id="c-proj">${opt('perspective', '원근', c.projection)}${opt('orthographic', '직교', c.projection)}</select></div>
        ${c.projection === 'perspective' ? num('c-fov', '화각 (°)', c.fovDeg, 'min="20" max="100" step="5"') : num('c-span', '보이는 세로 (cm)', c.orthoSpan, 'min="50" step="50"')}
        <div class="rs-field"><label for="c-aspect">비율</label><select id="c-aspect">${ASPECTS.map((a) => opt(a, a, c.aspect)).join('')}</select></div>
        <div class="rs-field"><label for="c-cut">앞쪽 벽</label><select id="c-cut">${opt('auto', '자동 숨김', c.cutaway)}${opt('none', '그대로', c.cutaway)}</select></div>
        ${num('c-x', '카메라 X', c.pos.x, 'step="10"')}${num('c-y', '카메라 Y', c.pos.y, 'step="10"')}
        ${num('c-h', '카메라 높이', c.pos.h, 'step="10"')}${num('c-th', '보는 점 높이', c.target.h, 'step="10"')}
        ${num('c-tx', '보는 점 X', c.target.x, 'step="10"')}${num('c-ty', '보는 점 Y', c.target.y, 'step="10"')}
      </div>
      <p class="rs-note">3D·평면 화면에서 <b>카메라 몸통</b>을 끌면 자리가, <b>동그란 점</b>(카메라 앞)을 끌면 보는 곳이 바뀌어요.</p>
      <div class="rs-row">
        <button class="rs-btn primary" data-act="camlook">카메라로 보기</button><button class="rs-btn" data-act="campreview">${previewOn ? '미리보기 끄기' : '미리보기 켜기'}</button>
        <button class="rs-btn" data-act="camgrab" ${view === 'cam' ? 'disabled title="3D·평면·걷기 보기에서 쓸 수 있어요"' : ''}>현재 시점으로 덮어쓰기</button>
        <button class="rs-btn" data-act="camfit">방에 다시 맞추기</button>
      </div>
    </section>
    <section class="rs-sec">
      <h2>이 카메라로 내보내기</h2>
      <div class="rs-fields">
        <div class="rs-field"><label for="c-fmt">형식</label><select id="c-fmt">${(Object.keys(FORMAT_NAME) as OutFormat[]).map((f) => opt(f, FORMAT_NAME[f], c.output.format)).join('')}</select></div>
        <div class="rs-field"><label for="c-size">크기</label><select id="c-size">${(['HD', 'FHD', 'QHD', '4K'] as SizeName[]).map((s) => opt(s, s, c.output.size)).join('')}</select></div>
        <div class="rs-field wide">${check('c-trans', '투명 배경', c.output.transparent, c.output.format === 'jpg')}</div>
      </div>
      <div class="rs-row"><button class="rs-btn primary" data-act="camexport">이미지 만들기</button><button class="rs-btn danger" data-act="del">카메라 삭제</button></div>
    </section>`
  } else if (sel?.kind === 'furniture' && cur) {
    const f = cur as FurnitureV2
    const t = furnitureTypeV2(f.type)
    el.innerHTML = `<section class="rs-sec">
      <h2>속성</h2><p class="rs-title">${esc(fname(f))}</p><p class="rs-sub">${t ? CATEGORY_NAME[t.category] : ''} · 기본 무료 팩 · 단위 cm</p>
      <div class="rs-fields">
        ${num('f-w', '가로', f.w, 'min="5" step="5"')}${num('f-d', '깊이', f.d, 'min="5" step="5"')}
        ${num('f-h', '높이', f.h, 'min="1" step="5"')}${num('f-rot', '회전 (°)', f.rot, 'step="15"')}
        ${num('f-x', '위치 X', f.x, 'step="5"')}${num('f-y', '위치 Y', f.y, 'step="5"')}
        <div class="rs-field wide"><label for="f-color">색</label><input type="color" id="f-color" value="${f.color}" /></div>
      </div>
      <div>${check('f-visible', '보이기', isVisible(f))}${check('f-locked', '잠금 (옮기기·삭제 막기)', !!f.locked)}${check('f-exportable', '내보내기에 포함', f.exportable !== false)}</div>
      <div class="rs-row">
        <button class="rs-btn" data-act="rot90" ${f.locked ? 'disabled' : ''}>90° 돌리기</button>
        <button class="rs-btn" data-act="dup">복제</button>
        <button class="rs-btn" data-act="sprite">스프라이트</button>
        <button class="rs-btn danger" data-act="del" ${f.locked ? 'disabled' : ''}>삭제</button>
      </div></section>`
  } else if (sel?.kind === 'wall' && cur) {
    const w = cur as Wall
    el.innerHTML = `<section class="rs-sec">
      <h2>속성</h2><p class="rs-title">벽 ${wallNo(w.id)}</p><p class="rs-sub">${floorName(project.currentFloorId)} · 단위 cm</p>
      <div class="rs-fields">${num('w-len', '길이', P.wallLength(w), 'min="20" step="10"')}${num('w-h', '높이', w.height, 'min="50" step="10"')}${num('w-t', '두께', w.thickness, 'min="2" step="1"')}</div>
      <div class="rs-row"><button class="rs-btn" data-act="adddoor">문 넣기</button><button class="rs-btn" data-act="addwin">창문 넣기</button><button class="rs-btn danger" data-act="del">삭제</button></div></section>`
  } else if (sel?.kind === 'opening' && cur) {
    const o = cur as Opening
    el.innerHTML = `<section class="rs-sec">
      <h2>속성</h2><p class="rs-title">${o.kind === 'door' ? '문' : '창문'}</p><p class="rs-sub">벽 ${wallNo(o.wallId)} · 단위 cm</p>
      <div class="rs-fields">${num('o-w', '폭', o.width, 'min="30" step="10"')}${num('o-h', '높이', o.height, 'min="30" step="5"')}${o.kind === 'window' ? num('o-sill', '바닥에서', o.sill, 'min="0" step="5"') : ''}
        <div class="rs-field wide"><label for="o-t">벽 위 위치</label><input type="range" id="o-t" min="0" max="1" step="0.01" value="${o.t}" /></div></div>
      <div class="rs-row"><button class="rs-btn danger" data-act="del">삭제</button></div></section>`
  } else {
    const b = P.planBounds(plan)
    const m2 = ((b.x1 - b.x0) * (b.y1 - b.y0)) / 10000
    const fl = PR.currentFloor(project)
    el.innerHTML = `<section class="rs-sec">
      <h2>프로젝트</h2>
      <div class="rs-fields">
        <div class="rs-field wide"><label for="pj-name">프로젝트 이름</label><input type="text" id="pj-name" value="${esc(project.name)}" /></div>
        <div class="rs-field"><label for="fl-name">이 층 이름</label><input type="text" id="fl-name" value="${esc(fl.name)}" /></div>
        ${num('pj-gap', '층 간격 (cm)', project.floorGap, 'min="200" step="10"')}
        <div class="rs-field"><label for="p-floor">바닥색</label><input type="color" id="p-floor" value="${plan.floorColor}" /></div>
        <div class="rs-field"><label for="p-wall">벽색</label><input type="color" id="p-wall" value="${plan.wallColor}" /></div>
      </div>
      <div class="rs-stat"><span>이 층 바깥 크기</span><b>${((b.x1 - b.x0) / 100).toFixed(1)} × ${((b.y1 - b.y0) / 100).toFixed(1)} m</b></div>
      <div class="rs-stat"><span>이 층 넓이 (대략)</span><b>${m2.toFixed(1)} m² · ${(m2 / 3.3058).toFixed(1)}평</b></div>
      <div class="rs-stat"><span>${CAMERA_ENABLED ? '층 · 카메라' : '층'}</span><b>${project.floors.length}개${CAMERA_ENABLED ? ` · ${project.cameras.length}개` : ''}</b></div>
    </section>
    <section class="rs-sec">
      <h2>v2 시제품에서 해볼 것</h2>
      <p class="rs-note">1. 화면 위 <b>1F · 2F</b> 탭으로 층을 바꾸고, <b>쌓아 보기</b>로 전체를 봐요.<br />${CAMERA_ENABLED ? '2. 왼쪽 <b>카메라</b>를 고르면 오른쪽 아래에 미리보기가 떠요. <b>카메라로 보기</b>로 찍힐 화면을 확인해요.<br />3' : '2'}. 위 <b>내보내기</b>에서 이미지(지금 3D 화면)·스프라이트·GLB/OBJ를 만들어요.</p>
      <p class="rs-note">내보낸 파일은 저장 버튼으로 받아요(확인 창이 떠요). 3D 파일과 스프라이트 묶음은 ZIP으로 저장돼요.</p>
    </section>`
  }
}

function renderPanels() {
  renderFloors()
  renderCams()
  renderTree()
  renderInspector()
  ;($('rs-undo') as HTMLButtonElement).disabled = !hist.canUndo()
  ;($('rs-redo') as HTMLButtonElement).disabled = !hist.canRedo()
  root.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)))
  viewEl.querySelectorAll<HTMLButtonElement>('[data-gizmo]').forEach((b) => b.setAttribute('aria-pressed', String(gizmoOn && b.dataset.gizmo === gizmoMode)))
  ;($('rs-tools') as HTMLElement).hidden = !editable() || view === 'walk'
  $('rs-floors').hidden = view === 'cam' // 카메라로 보는 동안은 층 탭을 숨겨 버튼과 겹치지 않게
  const sh = $('rs-shutter')
  sh.dataset.mode = view
  sh.hidden = stack || !CAMERA_ENABLED || !SHUTTER_ENABLED
  renderHint()
}

/* ───── 동작 ───── */
function addFurniture(type: string) {
  const t = furnitureTypeV2(type)
  if (!t || stack) return
  const b = P.planBounds(plan), n = plan.furniture.length
  const x = P.snapTo((b.x0 + b.x1) / 2 + ((n % 3) - 1) * 30, MOVE_SNAP), y = P.snapTo((b.y0 + b.y1) / 2 + (n % 2 ? 30 : -30), MOVE_SNAP)
  const next = P.addFurniture(plan, type, x, y, t)
  setTool('select')
  commit(next)
  select({ kind: 'furniture', id: next.furniture[next.furniture.length - 1].id })
  toast(`${t.name}을(를) 넣었어요.`)
}

function newCamera(kind: Preset | 'current') {
  const id = P.nextId('cam', project.cameras.map((c) => c.id))
  const n = project.cameras.length + 1
  const room = P.planBounds(plan)
  let cam: VCamera
  if (kind === 'current') {
    const preset: Preset = view === 'plan' ? 'top' : view === 'walk' ? 'fps' : 'interior'
    cam = makeCamera(preset, id, `카메라 ${n}`, project.currentFloorId, room, '16:9')
    grabCurrentView(cam)
  } else {
    cam = makeCamera(kind, id, `${PRESETS[kind].label} ${n}`, project.currentFloorId, room, '16:9', 250, walkStart(plan))
  }
  const next = PR.upsertCamera(project, cam)
  if (next === project) { toast('카메라는 50개까지 만들 수 있어요.'); return }
  commitProject(next)
  select({ kind: 'camera', id })
}
// 카메라를 고르면 그 카메라가 있는 층으로 간다 (다른 층에 있으면 아이콘·미리보기가 안 보이므로)
function goToCameraFloor(id: string) {
  const c = camById(id)
  if (!c) return
  if (view === 'cam') setView('3d')
  if (stack || c.floorId !== project.currentFloorId) {
    stack = false
    project = PR.selectFloor(project, c.floorId)
    syncPlan(); endWall()
    rebuild(); fit()
    toast(`${floorName(c.floorId)}로 이동했어요.`)
  }
}
// 지금 편집 화면의 시점을 카메라에 복사. 3D·걷기는 원근, 평면은 바로 위에서 보는 직교 카메라가 된다
function grabCurrentView(c: VCamera) {
  if (view === 'plan') {
    const t = orbitPlan.target
    c.projection = 'orthographic'
    c.target = { x: Math.round(t.x), y: Math.round(t.z), h: 0 }
    c.pos = { x: c.target.x, y: c.target.y, h: 5000 }
    c.orthoSpan = Math.max(50, Math.round((ortho.top - ortho.bottom) / ortho.zoom))
    return
  }
  if (view === 'walk') {
    const p = persp.position, f = persp.getWorldDirection(new THREE.Vector3())
    c.projection = 'perspective'
    c.pos = { x: Math.round(p.x), y: Math.round(p.z), h: Math.round(p.y) }
    c.target = { x: Math.round(p.x + f.x * 300), y: Math.round(p.z + f.z * 300), h: Math.round(p.y + f.y * 300) }
    c.fovDeg = Math.round(persp.fov)
    return
  }
  if (view === 'cam' && camView) {
    const v = camById(camView)
    if (v) { c.projection = v.projection; c.pos = { ...v.pos }; c.target = { ...v.target }; c.fovDeg = v.fovDeg; c.orthoSpan = v.orthoSpan; c.aspect = v.aspect }
    return
  }
  const t = orbit3d.target, p = persp.position
  c.pos = { x: Math.round(p.x), y: Math.round(p.z), h: Math.round(p.y) }
  c.target = { x: Math.round(t.x), y: Math.round(t.z), h: Math.round(t.y) }
  if (c.projection === 'perspective') c.fovDeg = Math.round(persp.fov)
  else c.orthoSpan = Math.round(2 * p.distanceTo(t) * Math.tan(THREE.MathUtils.degToRad(persp.fov) / 2))
}

function act(a: string) {
  if (a === 'addfloor') { commitProject(PR.addFloor(project)); select(null); fit(); toast('새 층을 만들었어요. 아래층 벽·문·창문을 복사했어요.'); return }
  if (a === 'stack') { stack = !stack; if (stack && view !== '3d') setView('3d'); select(null); rebuild(); fit(); renderPanels(); return }
  if (!sel) return
  const s = sel
  if (s.kind === 'camera') {
    const c = camById(s.id)
    if (!c) return
    if (a === 'del') { sel = null; commitProject(PR.removeCamera(project, c.id)); return }
    if (a === 'camlook') { lookThrough(c.id); return }
    if (a === 'campreview') { setPreview(!previewOn); return }
    if (a === 'camgrab') { const nc = { ...c, pos: { ...c.pos }, target: { ...c.target }, floorId: project.currentFloorId }; grabCurrentView(nc); commitProject(PR.upsertCamera(project, nc)); toast('지금 화면 시점을 카메라에 담았어요.'); return }
    if (a === 'camfit') {
      const fl = project.floors.find((f) => f.id === c.floorId)
      const room = P.planBounds(fl ? fl.plan : plan)
      const fresh = makeCamera(c.preset, c.id, c.name, c.floorId, room, c.aspect, 250, walkStart(fl ? fl.plan : plan))
      commitProject(PR.upsertCamera(project, { ...fresh, projection: c.projection, output: c.output, cutaway: c.cutaway }))
      return
    }
    if (a === 'camexport') { openExport('image', c.id); return }
    return
  }
  if (a === 'del') {
    if (s.kind === 'furniture' && isLocked(s.id)) return
    const next = s.kind === 'furniture' ? P.removeFurniture(plan, s.id) : s.kind === 'wall' ? P.removeWall(plan, s.id) : P.removeOpening(plan, s.id)
    sel = null
    commit(next)
    return
  }
  if (s.kind === 'furniture') {
    const f = findSel(s) as FurnitureV2
    if (a === 'rot90' && !f.locked) commit(P.updateFurniture(plan, f.id, { rot: normDeg(f.rot + 90) }))
    if (a === 'dup') {
      const next = P.addFurniture(plan, f.type, f.x + 30, f.y + 30, f)
      const id = next.furniture[next.furniture.length - 1].id
      commit(P.updateFurniture(next, id, { rot: f.rot }))
      select({ kind: 'furniture', id })
    }
    if (a === 'sprite') openExport('sprite')
  }
  if (s.kind === 'wall' && (a === 'adddoor' || a === 'addwin')) {
    const next = P.addOpening(plan, s.id, 0.5, a === 'adddoor' ? 'door' : 'window')
    if (next === plan) { toast('벽 가운데에 이미 문이나 창문이 있어요.'); return }
    commit(next)
    select({ kind: 'opening', id: next.openings[next.openings.length - 1].id })
  }
}

function onField(id: string, raw: string, checked: boolean) {
  const v = Number(raw)
  if (id === 'pj-name') return commitProject({ ...project, name: raw.trim() || project.name })
  if (id === 'fl-name') { const n = PR.renameFloor(project, project.currentFloorId, raw); if (n === project) { toast('비었거나 다른 층과 같은 이름이에요.'); renderPanels() } else commitProject(n); return }
  if (id === 'pj-gap') return Number.isFinite(v) && commitProject({ ...project, floorGap: Math.max(200, v) })
  if (id === 'p-floor') return commit({ ...plan, floorColor: raw })
  if (id === 'p-wall') return commit({ ...plan, wallColor: raw })
  const s = sel
  if (!s) return
  if (s.kind === 'camera') {
    const c = camById(s.id)
    if (!c) return
    const nc: VCamera = { ...c, pos: { ...c.pos }, target: { ...c.target }, output: { ...c.output } }
    if (id === 'c-name') { const name = raw.trim().slice(0, 30); if (!name || project.cameras.some((q) => q.id !== c.id && q.name === name)) { toast('비었거나 다른 카메라와 같은 이름이에요.'); renderPanels(); return } nc.name = name }
    if (id === 'c-proj') {
      nc.projection = raw as VCamera['projection']
      if (nc.projection === 'orthographic') nc.orthoSpan = fitOrthoSpan(nc, P.planBounds(plan))
    }
    if (id === 'c-fov' && Number.isFinite(v)) nc.fovDeg = Math.min(100, Math.max(20, v))
    if (id === 'c-span' && Number.isFinite(v)) nc.orthoSpan = Math.max(50, v)
    if (id === 'c-aspect') nc.aspect = raw as Aspect
    if (id === 'c-cut') nc.cutaway = raw === 'none' ? 'none' : 'auto'
    if (id === 'c-x' && Number.isFinite(v)) nc.pos.x = v
    if (id === 'c-y' && Number.isFinite(v)) nc.pos.y = v
    if (id === 'c-tx' && Number.isFinite(v)) nc.target.x = v
    if (id === 'c-ty' && Number.isFinite(v)) nc.target.y = v
    if (id === 'c-h' && Number.isFinite(v)) nc.pos.h = v
    if (id === 'c-th' && Number.isFinite(v)) nc.target.h = v
    if (id === 'c-fmt') { nc.output.format = raw as OutFormat; if (raw === 'jpg') nc.output.transparent = false }
    if (id === 'c-size') nc.output.size = raw as SizeName
    if (id === 'c-trans') nc.output.transparent = checked && nc.output.format !== 'jpg'
    commitProject(PR.upsertCamera(project, nc))
    if (view === 'cam' && camView === c.id) ($('rs-frame-name') as HTMLElement).textContent = `${nc.name} · ${PRESETS[nc.preset].label} · ${nc.aspect}`
    return
  }
  if (s.kind === 'furniture') {
    const f = findSel(s) as FurnitureV2
    if (id === 'f-color') return commit(P.updateFurniture(plan, s.id, { color: raw }))
    if (id === 'f-visible') return commit(P.updateFurniture(plan, s.id, { visible: checked } as Partial<FurnitureV2>))
    if (id === 'f-locked') return commit(P.updateFurniture(plan, s.id, { locked: checked } as Partial<FurnitureV2>))
    if (id === 'f-exportable') return commit(P.updateFurniture(plan, s.id, { exportable: checked } as Partial<FurnitureV2>))
    if (f.locked && /^f-(x|y|rot)$/.test(id)) { toast('잠긴 가구예요.'); renderPanels(); return }
    if (!Number.isFinite(v)) return renderPanels()
    const map: Record<string, Partial<FurnitureV2>> = { 'f-w': { w: Math.max(5, v) }, 'f-d': { d: Math.max(5, v) }, 'f-h': { h: Math.max(1, v) }, 'f-rot': { rot: normDeg(v) }, 'f-x': { x: v }, 'f-y': { y: v } }
    if (map[id]) commit(P.updateFurniture(plan, s.id, map[id]))
  } else if (s.kind === 'wall') {
    if (!Number.isFinite(v)) return renderPanels()
    const w = findSel(s) as Wall
    if (id === 'w-len') { const len = Math.max(P.MIN_WALL, v), cur = P.wallLength(w); commit(P.updateWall(plan, w.id, { b: { x: Math.round(w.a.x + ((w.b.x - w.a.x) / cur) * len), y: Math.round(w.a.y + ((w.b.y - w.a.y) / cur) * len) } })) }
    if (id === 'w-h') commit(P.updateWall(plan, w.id, { height: Math.max(50, v) }))
    if (id === 'w-t') commit(P.updateWall(plan, w.id, { thickness: Math.max(2, v) }))
  } else if (s.kind === 'opening') {
    if (!Number.isFinite(v)) return renderPanels()
    const map: Record<string, Partial<Opening>> = { 'o-w': { width: Math.max(30, v) }, 'o-h': { height: Math.max(30, v) }, 'o-sill': { sill: Math.max(0, v) }, 'o-t': { t: v } }
    if (!map[id]) return
    const next = P.updateOpening(plan, s.id, map[id])
    if (next === plan) { toast('다른 문·창문과 겹쳐서 바꿀 수 없어요.'); renderPanels(); return }
    commit(next)
  }
}

root.addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('button')
  if (!t) return
  const d = t.dataset
  if (d.view) { if (stack && d.view !== '3d') { stack = false; rebuild() } setView(d.view as View) }
  else if (d.tool) setTool(d.tool as Tool)
  else if (d.gizmo) { const m = d.gizmo as 'translate' | 'rotate'; gizmoOn = !(gizmoOn && gizmoMode === m); gizmoMode = m; attachGizmo(); renderPanels() }
  else if (d.add) addFurniture(d.add)
  else if (d.newcam) newCamera(d.newcam as Preset | 'current')
  else if (d.floor) { const wasStack = stack; stack = false; if (view === 'cam') setView('3d'); if (d.floor !== project.currentFloorId || wasStack) switchFloor(d.floor); if (view === 'walk') placeAtStairs() }
  else if (d.floorup) commitProject(PR.moveFloor(project, d.floorup, 1))
  else if (d.floordown) commitProject(PR.moveFloor(project, d.floordown, -1))
  else if (d.floordup) { commitProject(PR.duplicateFloor(project, d.floordup)); select(null) }
  else if (d.floordel) {
    if (project.floors.length <= 1) return
    const f = project.floors.find((x) => x.id === d.floordel)
    if (!t.dataset.confirm) { t.dataset.confirm = '1'; t.textContent = '?'; toast(`${f?.name ?? ''}을(를) 지우려면 ✕를 한 번 더 누르세요. 되돌리기로 되살릴 수 있어요.`); setTimeout(() => { if (t.isConnected) { delete t.dataset.confirm; t.textContent = '✕' } }, 3000); return }
    sel = null
    commitProject(PR.removeFloor(project, d.floordel))
  }
  else if (d.pick) {
    const [kind, id] = d.pick.split(':')
    if (kind === 'camera') goToCameraFloor(id)
    setTool('select')
    select({ kind: kind as NonNullable<Sel>['kind'], id })
  }
  else if (d.act) act(d.act)
  else if (t.id === 'rs-undo') undo()
  else if (t.id === 'rs-redo') redo()
  else if (t.id === 'rs-fit') fit()
  else if (t.id === 'rs-file') openFile(fileCtx)
  else if (t.id === 'rs-export') openExport('image')
  else if (t.id === 'rs-shot') shoot()
  else if (t.id === 'rs-shotsave') { if (lastShot) saveFile(lastShot.blob, lastShot.name) }
  else if (d.zoom) { pilotZoom(Number(d.zoom)); commitPilotSoon() }
})
$('rs-right').addEventListener('change', (e) => { const t = e.target as HTMLInputElement; if (t.id) onField(t.id, t.value, t.checked) })
$('rs-template').addEventListener('change', (e) => {
  const s = e.target as HTMLSelectElement
  const t = findTemplate(s.value)
  s.value = ''
  if (!t || stack) return
  sel = null
  setTool('select')
  commit({ ...t.build(), name: PR.currentFloor(project).name })
  fit()
  toast(`이 층을 ${t.name}(으)로 바꿨어요. 되돌리기로 돌아갈 수 있어요.`)
})

window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement).tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.querySelector('.rs-modal')) return
  const k = e.key.toLowerCase()
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return }
  if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); return }
  if (view === 'walk') {
    if (k === ' ' && SHUTTER_ENABLED) { e.preventDefault(); shoot(); return }
    if (k === 'f' && !e.repeat) { e.preventDefault(); interact(); return }
    if (k === 'g' && !e.repeat) { e.preventDefault(); toggleFullscreen(); return }
    if (k === 'p' && !e.repeat) { fpsOn = !fpsOn; fpsEl.hidden = !fpsOn; return } // 화면 부드러움 확인용 FPS 표시
    if (['w', 'a', 's', 'd', 'q', 'e', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { keys.add(k); e.preventDefault() }
    if (k === 'escape') { if (mouseLocked() || document.fullscreenElement) return; setView('3d') } // 마우스 잠금·전체화면 해제는 브라우저가 처리
    return
  }
  if (view === 'cam') {
    if (k === 'escape') { setView('3d'); return }
    if (!PILOT_ENABLED) return
    if (k === ' ') { e.preventDefault(); shoot(); return }
    if (['w', 'a', 's', 'd', 'q', 'e', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { keys.add(k); e.preventDefault() }
    if (k === '+' || k === '=') { pilotZoom(1); commitPilotSoon() }
    if (k === '-') { pilotZoom(-1); commitPilotSoon() }
    return
  }
  if (k === ' ' && view !== 'plan' && SHUTTER_ENABLED) { e.preventDefault(); shoot(); return }
  if (k === 'escape') { if (wallStart) endWall(); else if (tool !== 'select') setTool('select'); else select(null) }
  else if (k === 'delete' || k === 'backspace') { if (sel) { e.preventDefault(); act('del') } }
  else if (k === 'v') setTool('select')
  else if (k === 'l') setTool('wall')
  else if (k === 'o') setTool('door')
  else if (k === 'n') setTool('window')
  else if (k === 'w') { gizmoOn = true; gizmoMode = 'translate'; attachGizmo(); renderPanels() }
  else if (k === 'e') { gizmoOn = true; gizmoMode = 'rotate'; attachGizmo(); renderPanels() }
  else if (k === 'r') act('rot90')
  else if (k === 'f') fit()
})
window.addEventListener('keyup', (e) => { keys.delete(e.key.toLowerCase()); if (view === 'cam') commitPilotSoon() })
viewEl.addEventListener('wheel', (e) => {
  if (view !== 'cam' || !PILOT_ENABLED) return
  e.preventDefault()
  pilotZoom(e.deltaY < 0 ? 1 : -1)
  commitPilotSoon()
}, { passive: false })
window.addEventListener('blur', () => { keys.clear(); padHeld.clear() })

function setPreview(on: boolean, say = true) {
  previewOn = on
  const cb = document.getElementById('rs-previewon') as HTMLInputElement | null
  if (cb) cb.checked = on
  if (!on) previewEl.hidden = true
  if (say) toast(on ? '미리보기 창을 켰어요.' : '미리보기 창을 껐어요. 카메라는 그대로예요. 왼쪽 "미리보기 창 표시"로 다시 켜요.')
  renderPanels()
}
function setCamIcons(on: boolean) {
  camIcons = on
  const cb = document.getElementById('rs-camicons') as HTMLInputElement | null
  if (cb) cb.checked = on
  updateCamHelpers()
}

/* ───── 그리기 반복: 편집 화면 + (카메라 고르면) 미리보기 창 / (카메라로 보기) 틀 ───── */
const clock = new THREE.Clock()
let fpsOn = false, fpsN = 0, fpsT = 0, fpsWorst = 0
const tmp = new THREE.Vector3()
function setCutawayFor(c: VCamera | null) {
  const hide = c && c.cutaway === 'auto' ? cutawayWalls(plan, { x: c.pos.x, y: c.pos.y }) : null
  for (const f of wallFades) {
    f.mesh.visible = !hide || !hide.has(f.wallId)
    ;(f.mesh.material as THREE.MeshStandardMaterial).opacity = 1
  }
}
function frame() {
  // 화면이 느린 기기(초당 10장)에서도 제 속도로 걷도록 한 번에 0.1초까지 반영 (한 걸음 22cm < 벽 충돌 두께 54cm라 벽을 뚫지 않는다)
  const rawDt = clock.getDelta()
  const dt = Math.min(rawDt, 0.1)
  if (fpsOn) {
    fpsN++; fpsT += rawDt; fpsWorst = Math.max(fpsWorst, rawDt)
    if (fpsT >= 1) { fpsEl.textContent = `${Math.round(fpsN / fpsT)} FPS · 가장 느린 장면 ${Math.round(fpsWorst * 1000)}ms (P 끄기)`; fpsN = 0; fpsT = 0; fpsWorst = 0 }
  }
  const W = viewEl.clientWidth, H = viewEl.clientHeight
  renderer.setScissorTest(false)
  renderer.setViewport(0, 0, W, H)
  if (view === 'cam' && camView) {
    previewEl.hidden = true
    if (PILOT_ENABLED) pilotStep(dt)
    const c = pilot ?? camById(camView)
    if (c) {
      setCutawayFor(c)
      const fr = frameRect(c, W, H)
      Object.assign(frameEl.style, { left: `${fr.x}px`, top: `${fr.y}px`, width: `${fr.w}px`, height: `${fr.h}px` })
      const gv = gizmoHelper.visible
      helpers.visible = false; gizmoHelper.visible = false
      renderer.render(scene, threeCam(c, 0, W / H, fr.scale))
      helpers.visible = true; gizmoHelper.visible = gv
    }
  } else {
    if (view === 'walk') { walkStep(dt); stairStep(dt); updateAim() } else fadeEl.style.opacity = '0'
    if (updateDoors(dt) && view === 'walk') renderer.shadowMap.needsUpdate = true // 걷기에서는 그림자를 문이 움직일 때만 다시 계산
    if (view === '3d') {
      orbit3d.update()
      camera.getWorldPosition(tmp)
      for (const f of wallFades) {
        const dist = ((tmp.x - f.px) * f.nx + (tmp.z - f.pz) * f.nz) * f.inside
        if (dist < -30) f.faded = true
        else if (dist > 30) f.faded = false
        f.mesh.visible = true
        ;(f.mesh.material as THREE.MeshStandardMaterial).opacity = f.faded ? 0.18 : 1
      }
    } else {
      orbitPlan.update()
      for (const f of wallFades) { f.mesh.visible = true; (f.mesh.material as THREE.MeshStandardMaterial).opacity = 1 }
    }
    renderer.render(scene, camera)
    // 미리보기 창: 고른 카메라 시점 (초당 최대 10번)
    const pc = CAMERA_ENABLED && previewOn && sel?.kind === 'camera' && !stack ? (camDraft && camDraft.id === sel.id ? camDraft : camById(sel.id)) : undefined
    previewEl.hidden = !pc || pc.floorId !== project.currentFloorId
    if (pc && !previewEl.hidden) {
      const ar = aspectRatio(pc.aspect)
      const pw = Math.min(W * 0.42, 280), ph = pw / ar
      const ph2 = Math.min(ph, H * 0.4), pw2 = ph2 * ar
      const px = view === 'walk' ? 12 : W - 12 - pw2 // 걷기에서는 이동 버튼과 겹치지 않게 왼쪽
      Object.assign(previewEl.style, { width: `${pw2}px`, height: `${ph2}px`, left: `${px}px`, right: 'auto' })
      ;($('rs-preview-name') as HTMLElement).textContent = `미리보기 · ${pc.name}`
      {
        const x = px, y = 52 // CSS 기준 아래 → WebGL은 아래에서 위
        const fades = wallFades.map((f) => [f.mesh.visible, (f.mesh.material as THREE.MeshStandardMaterial).opacity] as const)
        setCutawayFor(pc)
        const gv = gizmoHelper.visible, grv = grid.visible
        helpers.visible = false; gizmoHelper.visible = false; grid.visible = false
        renderer.setScissorTest(true)
        renderer.setScissor(x, y, pw2, ph2)
        renderer.setViewport(x, y, pw2, ph2)
        renderer.render(scene, threeCam(pc, 0, ar))
        renderer.setScissorTest(false)
        helpers.visible = true; gizmoHelper.visible = gv; grid.visible = grv
        wallFades.forEach((f, i) => { f.mesh.visible = fades[i][0]; (f.mesh.material as THREE.MeshStandardMaterial).opacity = fades[i][1] })
      }
    }
  }
  requestAnimationFrame(frame)
}

/* ───── 따로 나눈 화면(내보내기·저장·카메라 관리)에 앱 상태를 넘기는 연결 ───── */
initExport({ project: () => project, plan: () => plan, sel: () => sel, camById, floorName, grabCurrentView })
const fileCtx = { project: () => project, replaceProject: (p: PR.Project) => { sel = null; stack = false; commitProject(p); fit() } }
const camMgrCtx = {
  project: () => project,
  floorName,
  camIcons: () => camIcons,
  setCamIcons,
  deleteCamera: (id: string) => { if (sel?.kind === 'camera' && sel.id === id) sel = null; commitProject(PR.removeCamera(project, id)) },
  showCamera: (id: string) => { setCamIcons(true); if (view === 'walk' || view === 'cam') setView('3d'); select({ kind: 'camera', id }) },
  lookCamera: (id: string) => { select({ kind: 'camera', id }); lookThrough(id) },
}
initDownloads()

rebuild()
resize()
setTool('select')
fit()
renderPanels()
requestAnimationFrame(frame)
// 테스트용: 카메라 아이콘(몸통·공)의 화면 좌표
function camScreen(id: string) {
  const r = renderer.domElement.getBoundingClientRect()
  const out: Record<string, { x: number; y: number }> = {}
  helpers.children.forEach((o) => {
    const pk = o.userData.camPick as { id: string; part: string } | undefined
    if (!pk || pk.id !== id) return
    const v = o.getWorldPosition(new THREE.Vector3()).project(camera)
    out[pk.part] = { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }
  })
  return out
}
;(window as unknown as { __room: unknown }).__room = { get project() { return project }, get scene() { return scene }, get plan() { return plan }, get sel() { return sel }, get view() { return view }, openExport, select, lookThrough, camScreen, walkTo: (x: number, z: number, yawDeg: number, pitchRad = 0) => { persp.position.x = x; persp.position.z = z; yaw = THREE.MathUtils.degToRad(yawDeg); pitch = pitchRad; applyLook() }, interactNow: () => interact(), isSeated: () => !!seated, aimName: () => targetEl.textContent, setShadowType: (t: number) => { renderer.shadowMap.type = t as THREE.ShadowMapType; scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true }); renderer.shadowMap.needsUpdate = true }, arrive: (floorId: string, type: string) => {
    switchFloor(floorId); placeAtStairs(type)
    const f = stairOf(plan, type) ?? stairOf(plan)
    const ws = walkStart(plan)
    aim.setFromCamera(new THREE.Vector2(0, 0), persp); aim.far = 3000
    const h = aim.intersectObjects(world.children, true).find((x) => (x.object as THREE.Mesh).isMesh)
    const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)); aim.set(persp.position.clone().setY(100), fwd); aim.far = 3000
    const hh = aim.intersectObjects(world.children, true).find((x) => (x.object as THREE.Mesh).isMesh)
    return { floor: floorId, type, hasStair: !!stairOf(plan, type), stair: f ? { x: f.x, y: f.y, rot: f.rot } : null, pos: { x: Math.round(persp.position.x), z: Math.round(persp.position.z) }, yawDeg: Math.round(THREE.MathUtils.radToDeg(yaw)), usedFallback: Math.hypot(persp.position.x - ws.x, persp.position.z - ws.y) < 2, wallAheadCm: hh ? Math.round(hh.distance) : null, lookHit: h ? { d: Math.round(h.distance), ref: (h.object.userData.ref as Ref | undefined)?.kind } : null }
  }, perf: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, meshes: (() => { let n = 0; scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) n++ }); return n })() }), setShadow: (on: boolean) => { renderer.shadowMap.enabled = on; sun.castShadow = on; scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true }) }, look: () => ({ yaw, pitch, pend: [lookDX, lookDY] }), walkPos: () => ({ x: Math.round(persp.position.x), y: Math.round(persp.position.z), eye: Math.round(persp.position.y), ground: Math.round(floorH) }),
  doors: () => doorLeaves.map((d) => ({ x: Math.round(d.cx), y: Math.round(d.cz), open: Math.round(d.open * 100) / 100 })) }
