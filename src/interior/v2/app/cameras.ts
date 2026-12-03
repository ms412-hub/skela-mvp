// 가상 카메라: 아이콘, 카메라로 보기, 직접 조종, 찰칵, 만들기, 미리보기·표시 스위치
import * as THREE from 'three'
import * as P from '../../Plan.ts'
import { walkStart } from '../../unityExport.ts'
import { PRESETS, aspectRatio, makeCamera, toThree, type Preset, type VCamera } from '../camera.ts'
import * as PR from '../project.ts'
import { aimHandle } from '../cameraAim.ts'
import { fileName, outputSize } from '../exportJob.ts'
import { S } from './state.ts'
import { CAMERA_ENABLED, PILOT_ENABLED, SHUTTER_ENABLED } from './config.ts'
import { $, cssVar, toast } from './dom.ts'
import { disposeGroup, threeCam } from './threeUtil.ts'
import { saveFile, toBlob } from './files.ts'
import { renderImage } from './exporter.ts'
import { openCamManager } from './cameraManager.ts'
import { helpers, orbit3d, orbitPlan, ortho, persp, rebuild } from './scene.ts'
import { camById, commitProject, floorName, select, syncPlan } from './store.ts'
import { fit, setView } from './view.ts'
import { frameEl, padEl, previewEl } from './elements.ts'
import { renderPanels } from './panels.ts'
import { keys, padHeld } from './walk.ts'
import { endWall } from './input.ts'

// 카메라를 끄는 중이면 아직 저장하지 않은 임시 카메라(camDraft)로 그린다
export function updateCamHelpers() {
  disposeGroup(helpers)
  if (!CAMERA_ENABLED || !S.camIcons) return
  if (S.stack || S.view === 'cam' || S.view === 'walk') return // 걷기에서는 아이콘이 눈앞을 가리므로 숨긴다
  const accent = new THREE.Color(cssVar('--accent'))
  for (const c0 of S.project.cameras) {
    const c = S.camDraft && S.camDraft.id === c0.id ? S.camDraft : c0
    if (c.floorId !== S.project.currentFloorId) continue
    const on = S.sel?.kind === 'camera' && S.sel.id === c.id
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

// 가상 카메라로 보기: 편집 카메라는 그대로 두고, 화면만 그 카메라 시점 + 비율 틀로 그린다
export function lookThrough(id: string) {
  const c = camById(id)
  if (!c) return
  if (c.floorId !== S.project.currentFloorId) { S.project = PR.selectFloor(S.project, c.floorId); syncPlan(); rebuild() }
  if (S.stack) { S.stack = false; rebuild() }
  commitPilot()
  S.camView = id
  S.pilot = cloneCam(c)
  setView('cam')
  S.view = 'cam'
  padEl.hidden = !PILOT_ENABLED
  frameEl.hidden = false
  ;($('rs-frame-name') as HTMLElement).textContent = `${c.name} · ${PRESETS[c.preset].label} · ${c.aspect}`
  renderPanels()
}

/* ───── 카메라 안에서 직접 조종 (카메라로 보기 상태) ───── */
// 조종 중인 카메라는 임시 사본(pilot)에서 바꾸고, 손을 뗄 때 한 번만 저장한다 (되돌리기 한 단계)
export const cloneCam = (c: VCamera): VCamera => ({ ...c, pos: { ...c.pos }, target: { ...c.target }, output: { ...c.output } })
export function commitPilot() {
  clearTimeout(S.pilotTimer)
  if (!S.pilot || !S.pilotDirty) return
  S.pilotDirty = false
  commitProject(PR.upsertCamera(S.project, cloneCam(S.pilot)))
}
export const commitPilotSoon = () => { clearTimeout(S.pilotTimer); S.pilotTimer = window.setTimeout(commitPilot, 450) }
// 보는 방향: 원근은 카메라 자리에서 보는 점 방향, 직교는 보는 점에서 카메라 방향
export function angles(c: VCamera) {
  const persp3 = c.projection === 'perspective'
  const [ax, ay, ah] = persp3 ? [c.target.x - c.pos.x, c.target.y - c.pos.y, c.target.h - c.pos.h] : [c.pos.x - c.target.x, c.pos.y - c.target.y, c.pos.h - c.target.h]
  return { yaw: Math.atan2(ay, ax), pitch: Math.atan2(ah, Math.hypot(ax, ay)), dist: Math.hypot(ax, ay, ah) || 1 }
}
export function setAngles(c: VCamera, yawA: number, pitchA: number) {
  const { dist } = angles(c)
  const dx = Math.cos(pitchA) * Math.cos(yawA) * dist, dy = Math.cos(pitchA) * Math.sin(yawA) * dist, dh = Math.sin(pitchA) * dist
  if (c.projection === 'perspective') c.target = { x: c.pos.x + dx, y: c.pos.y + dy, h: c.pos.h + dh }
  else c.pos = { x: c.target.x + dx, y: c.target.y + dy, h: c.target.h + dh }
}
// 끌기: 오른쪽으로 끌면 오른쪽을 보고, 위로 끌면 위를 본다. 직교 카메라는 보는 점을 중심으로 돈다
export function pilotLook(dx: number, dy: number) {
  if (!S.pilot) return
  const a = angles(S.pilot)
  if (S.pilot.projection === 'perspective') setAngles(S.pilot, a.yaw + dx * 0.004, Math.max(-1.4, Math.min(1.4, a.pitch - dy * 0.004)))
  else setAngles(S.pilot, a.yaw - dx * 0.004, Math.max(0.09, Math.min(1.5706, a.pitch + dy * 0.004)))
  S.pilotDirty = true
}
// 확대·축소: 원근은 화각, 직교는 보이는 세로 길이
export function pilotZoom(dir: number) {
  if (!S.pilot) return
  const k = dir > 0 ? 0.9 : 1 / 0.9
  if (S.pilot.projection === 'perspective') S.pilot.fovDeg = Math.round(Math.min(100, Math.max(20, S.pilot.fovDeg * k)))
  else S.pilot.orthoSpan = Math.round(Math.max(50, S.pilot.orthoSpan * k))
  S.pilotDirty = true
}
// 이동: W·S 앞뒤, A·D 옆, Q·E 높이. 카메라와 보는 점을 같이 옮긴다
export function pilotStep(dt: number) {
  if (!S.pilot) return
  let f = 0, s = 0, u = 0
  if (keys.has('w') || keys.has('arrowup') || padHeld.has('f')) f += 1
  if (keys.has('s') || keys.has('arrowdown') || padHeld.has('b')) f -= 1
  if (keys.has('d') || keys.has('arrowright') || padHeld.has('r')) s += 1
  if (keys.has('a') || keys.has('arrowleft') || padHeld.has('l')) s -= 1
  if (keys.has('e')) u += 1
  if (keys.has('q')) u -= 1
  if (!f && !s && !u) return
  const fast = keys.has('shift') ? 2 : 1
  const speed = (S.pilot.projection === 'perspective' ? 150 : S.pilot.orthoSpan * 0.6) * dt * fast
  const yawA = Math.atan2(S.pilot.target.y - S.pilot.pos.y, S.pilot.target.x - S.pilot.pos.x)
  const fx = Math.cos(yawA), fy = Math.sin(yawA) // 앞(평면도)
  const rx = -fy, ry = fx // 오른쪽 (y가 아래인 평면도에서 앞을 시계 방향 90°)
  const mx = (fx * f + rx * s) * speed, my = (fy * f + ry * s) * speed, mh = u * speed
  S.pilot.pos = { x: S.pilot.pos.x + mx, y: S.pilot.pos.y + my, h: S.pilot.pos.h + mh }
  S.pilot.target = { x: S.pilot.target.x + mx, y: S.pilot.target.y + my, h: S.pilot.target.h + mh }
  S.pilotDirty = true
  commitPilotSoon()
}

/* ───── 찰칵: 지금 보이는 장면을 바로 이미지로 ───── */
export async function shoot() {
  if (!CAMERA_ENABLED || !SHUTTER_ENABLED) return
  if (S.stack) { toast('쌓아 보기에서는 찍을 수 없어요. 층을 골라주세요.'); return }
  let cam: VCamera
  if (S.view === 'cam' && S.pilot) cam = cloneCam(S.pilot)
  else {
    const preset: Preset = S.view === 'plan' ? 'top' : S.view === 'walk' ? 'fps' : 'interior'
    cam = makeCamera(preset, 'shot', '지금 화면', S.project.currentFloorId, P.planBounds(S.plan), '16:9')
    grabCurrentView(cam)
    cam.cutaway = S.view === 'walk' ? 'none' : 'auto'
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
    const name = fileName([S.project.name, floorName(cam.floorId), cam.name, stamp], fmt === 'jpg' ? 'jpg' : 'png')
    if (S.lastShot) URL.revokeObjectURL(S.lastShot.url)
    S.lastShot = { blob, name, url: URL.createObjectURL(blob) }
    ;($('rs-shotimg') as HTMLImageElement).src = S.lastShot.url
    $('rs-shotname').textContent = `${w}×${h}`
    const chip = $('rs-shotchip')
    chip.hidden = false
    clearTimeout(S.chipTimer)
    S.chipTimer = window.setTimeout(() => { chip.hidden = true }, 9000)
    await saveFile(blob, name)
  } catch (e) {
    toast((e as Error).message || '찍지 못했어요.')
  } finally {
    btn.disabled = false
  }
}

export function newCamera(kind: Preset | 'current') {
  const id = P.nextId('cam', S.project.cameras.map((c) => c.id))
  const n = S.project.cameras.length + 1
  const room = P.planBounds(S.plan)
  let cam: VCamera
  if (kind === 'current') {
    const preset: Preset = S.view === 'plan' ? 'top' : S.view === 'walk' ? 'fps' : 'interior'
    cam = makeCamera(preset, id, `카메라 ${n}`, S.project.currentFloorId, room, '16:9')
    grabCurrentView(cam)
  } else {
    cam = makeCamera(kind, id, `${PRESETS[kind].label} ${n}`, S.project.currentFloorId, room, '16:9', 250, walkStart(S.plan))
  }
  const next = PR.upsertCamera(S.project, cam)
  if (next === S.project) { toast('카메라는 50개까지 만들 수 있어요.'); return }
  commitProject(next)
  select({ kind: 'camera', id })
}
// 카메라를 고르면 그 카메라가 있는 층으로 간다 (다른 층에 있으면 아이콘·미리보기가 안 보이므로)
export function goToCameraFloor(id: string) {
  const c = camById(id)
  if (!c) return
  if (S.view === 'cam') setView('3d')
  if (S.stack || c.floorId !== S.project.currentFloorId) {
    S.stack = false
    S.project = PR.selectFloor(S.project, c.floorId)
    syncPlan(); endWall()
    rebuild(); fit()
    toast(`${floorName(c.floorId)}로 이동했어요.`)
  }
}
// 지금 편집 화면의 시점을 카메라에 복사. 3D·걷기는 원근, 평면은 바로 위에서 보는 직교 카메라가 된다
export function grabCurrentView(c: VCamera) {
  if (S.view === 'plan') {
    const t = orbitPlan.target
    c.projection = 'orthographic'
    c.target = { x: Math.round(t.x), y: Math.round(t.z), h: 0 }
    c.pos = { x: c.target.x, y: c.target.y, h: 5000 }
    c.orthoSpan = Math.max(50, Math.round((ortho.top - ortho.bottom) / ortho.zoom))
    return
  }
  if (S.view === 'walk') {
    const p = persp.position, f = persp.getWorldDirection(new THREE.Vector3())
    c.projection = 'perspective'
    c.pos = { x: Math.round(p.x), y: Math.round(p.z), h: Math.round(p.y) }
    c.target = { x: Math.round(p.x + f.x * 300), y: Math.round(p.z + f.z * 300), h: Math.round(p.y + f.y * 300) }
    c.fovDeg = Math.round(persp.fov)
    return
  }
  if (S.view === 'cam' && S.camView) {
    const v = camById(S.camView)
    if (v) { c.projection = v.projection; c.pos = { ...v.pos }; c.target = { ...v.target }; c.fovDeg = v.fovDeg; c.orthoSpan = v.orthoSpan; c.aspect = v.aspect }
    return
  }
  const t = orbit3d.target, p = persp.position
  c.pos = { x: Math.round(p.x), y: Math.round(p.z), h: Math.round(p.y) }
  c.target = { x: Math.round(t.x), y: Math.round(t.z), h: Math.round(t.y) }
  if (c.projection === 'perspective') c.fovDeg = Math.round(persp.fov)
  else c.orthoSpan = Math.round(2 * p.distanceTo(t) * Math.tan(THREE.MathUtils.degToRad(persp.fov) / 2))
}

export function setPreview(on: boolean, say = true) {
  S.previewOn = on
  const cb = document.getElementById('rs-previewon') as HTMLInputElement | null
  if (cb) cb.checked = on
  if (!on) previewEl.hidden = true
  if (say) toast(on ? '미리보기 창을 켰어요.' : '미리보기 창을 껐어요. 카메라는 그대로예요. 왼쪽 "미리보기 창 표시"로 다시 켜요.')
  renderPanels()
}
export function setCamIcons(on: boolean) {
  S.camIcons = on
  const cb = document.getElementById('rs-camicons') as HTMLInputElement | null
  if (cb) cb.checked = on
  updateCamHelpers()
}

// 카메라 관리 창에 넘기는 연결
const camMgrCtx = {
  project: () => S.project,
  floorName: (id: string) => floorName(id),
  camIcons: () => S.camIcons,
  setCamIcons: (on: boolean) => setCamIcons(on),
  deleteCamera: (id: string) => { if (S.sel?.kind === 'camera' && S.sel.id === id) S.sel = null; commitProject(PR.removeCamera(S.project, id)) },
  showCamera: (id: string) => { setCamIcons(true); if (S.view === 'walk' || S.view === 'cam') setView('3d'); select({ kind: 'camera', id }) },
  lookCamera: (id: string) => { select({ kind: 'camera', id }); lookThrough(id) },
}

// 이벤트 연결 같은 시작 작업: main.ts가 원래 순서대로 부른다
export function initCameras() {
  
  $('rs-cammgr')?.addEventListener('click', () => openCamManager(camMgrCtx))
  $('rs-previewon')?.addEventListener('change', (e) => setPreview((e.target as HTMLInputElement).checked, false))
  $('rs-preview-x').addEventListener('click', () => setPreview(false))
  $('rs-camicons')?.addEventListener('change', (e) => setCamIcons((e.target as HTMLInputElement).checked))
}

