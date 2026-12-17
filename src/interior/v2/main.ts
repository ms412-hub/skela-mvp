// Skela Room v2 시제품: 기존 편집기(studio/main.ts, 수정하지 않음)를 바탕으로
// 1단계(층 탭, Plan v2, 계단)와 2단계(가상 카메라, 이미지·스프라이트·GLB·OBJ 내보내기)를 붙인 별도 화면.
// 계산은 모두 v2/*.ts 순수 함수에 있고 이 파일은 화면만 맡는다. 단위는 cm, 3D 파일을 쓸 때만 m로 바꾼다.
import * as THREE from 'three'
import * as P from '../Plan.ts'
import { walkStart } from '../unityExport.ts'
import { cutawayWalls } from './scene2.ts'
import { aspectRatio, type VCamera } from './camera.ts'
import type { Ref } from './app/types.ts'
import { S } from './app/state.ts'
import { modelsOn } from './app/models.ts'
import { setWallOpacity } from './app/sceneBoxes.ts'
import { CAMERA_ENABLED, PILOT_ENABLED } from './app/config.ts'
import { $ } from './app/dom.ts'
import { threeCam, frameRect } from './app/threeUtil.ts'
import { initDownloads } from './app/files.ts'
import { initExport, openExport } from './app/exporter.ts'
import { fadeEl, fpsEl, frameEl, previewEl, targetEl, viewEl } from './app/elements.ts'
import { otherFloors, gizmo, gizmoHelper, grid, helpers, orbit3d, orbitPlan, persp, rebuild, renderer, scene, sun, world } from './app/scene.ts'
import { grabCurrentView, lookThrough, pilotStep } from './app/cameras.ts'
import { camById, commit, floorName, select, switchFloor } from './app/store.ts'
import { furnitureTypeV2 } from './catalog2.ts'
import { addRoom } from './housing.ts'
import { updateOutside, aim, interact, placeAtStairs, stairOf, stairStep, updateAim, updateDoors, walkStep } from './app/walk.ts'
import { applyLook, fit, resize } from './app/view.ts'
import { setTool } from './app/input.ts'
import { renderPanels } from './app/panels.ts'
import { initView } from './app/view.ts'
import { openFurnMenu } from './app/furnMenu.ts'
import { gizmoPicker, gizmoHitLocal, pick, bodyBeatsGizmo, initInput } from './app/input.ts'
import { initWalk } from './app/walk.ts'
import { initCameras } from './app/cameras.ts'
import { initPanels } from './app/panels.ts'
import { initActions } from './app/actions.ts'
import { initHome, openHome, openBuilding } from './app/home.ts'
import { initTheme } from './app/theme.ts'
import { initDrawings } from './app/drawingsUi.ts'
import { cadActive, cadFrame, initCad } from './app/cadView.ts'
import { initHousing, quickVisible } from './app/housingUi.ts'
import { initScript } from './app/scriptUi.ts'
import { thumbsMade } from './app/thumbs.ts'
import { sectionOn, sectionCapped } from './app/section.ts'
import { underlay } from './app/underlay.ts'
import '../studio/studio.css'
import './v2.css'

/* ───── 그리기 반복: 편집 화면 + (카메라 고르면) 미리보기 창 / (카메라로 보기) 틀 ───── */
const clock = new THREE.Clock()
const tmp = new THREE.Vector3()
function setCutawayFor(c: VCamera | null) {
  const hide = c && c.cutaway === 'auto' ? cutawayWalls(S.plan, { x: c.pos.x, y: c.pos.y }) : null
  for (const f of S.wallFades) {
    f.mesh.visible = !hide || !hide.has(f.wallId)
    ;setWallOpacity(f.mesh, 1)
  }
}
function frame() {
  // 화면이 느린 기기(초당 10장)에서도 제 속도로 걷도록 한 번에 0.1초까지 반영 (한 걸음 22cm < 벽 충돌 두께 54cm라 벽을 뚫지 않는다)
  const rawDt = clock.getDelta()
  const dt = Math.min(rawDt, 0.1)
  if (S.fpsOn) {
    S.fpsN++; S.fpsT += rawDt; S.fpsWorst = Math.max(S.fpsWorst, rawDt)
    if (S.fpsT >= 1) { fpsEl.textContent = `${Math.round(S.fpsN / S.fpsT)} FPS · 가장 느린 장면 ${Math.round(S.fpsWorst * 1000)}ms (P 끄기)`; S.fpsN = 0; S.fpsT = 0; S.fpsWorst = 0 }
  }
  const W = viewEl.clientWidth, H = viewEl.clientHeight
  renderer.setScissorTest(false)
  renderer.setViewport(0, 0, W, H)
  if (S.view === 'cam' && S.camView) {
    previewEl.hidden = true
    if (PILOT_ENABLED) pilotStep(dt)
    const c = S.pilot ?? camById(S.camView)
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
    if (S.view === 'walk') { walkStep(dt); stairStep(dt); updateAim(); updateOutside() } else fadeEl.style.opacity = '0'
    if (updateDoors(dt) && S.view === 'walk') renderer.shadowMap.needsUpdate = true // 걷기에서는 그림자를 문이 움직일 때만 다시 계산
    if (S.view === '3d') {
      orbit3d.update()
      S.camera.getWorldPosition(tmp)
      for (const f of S.wallFades) {
        const dist = ((tmp.x - f.px) * f.nx + (tmp.z - f.pz) * f.nz) * f.inside
        if (sectionOn()) f.faded = false // 단면으로 자르는 동안은 벽을 흐리지 않는다
        else if (dist < -30) f.faded = true
        else if (dist > 30) f.faded = false
        f.mesh.visible = true
        ;setWallOpacity(f.mesh, f.faded ? 0.18 : 1)
      }
    } else {
      orbitPlan.update()
      for (const f of S.wallFades) { f.mesh.visible = true; setWallOpacity(f.mesh, 1) }
    }
    if (cadActive()) {
      // CAD 보기: 3D 장면(벽·가구·바닥·격자) 대신 뒤에 깐 CAD 도면이 보이게 한다. 카메라 아이콘·손잡이·벽 미리보기는 그대로 그린다
      const bg = scene.background, gv = grid.visible
      scene.background = null; world.visible = false; grid.visible = false
      renderer.setClearColor(0x000000, 0)
      renderer.render(scene, S.camera)
      scene.background = bg; world.visible = true; grid.visible = gv
    } else renderer.render(scene, S.camera)
    cadFrame()
    // 미리보기 창: 고른 카메라 시점 (초당 최대 10번)
    const pc = CAMERA_ENABLED && S.previewOn && S.sel?.kind === 'camera' && !S.stack ? (S.camDraft && S.camDraft.id === S.sel.id ? S.camDraft : camById(S.sel.id)) : undefined
    previewEl.hidden = !pc || pc.floorId !== S.project.currentFloorId
    if (pc && !previewEl.hidden) {
      const ar = aspectRatio(pc.aspect)
      const pw = Math.min(W * 0.42, 280), ph = pw / ar
      const ph2 = Math.min(ph, H * 0.4), pw2 = ph2 * ar
      const px = S.view === 'walk' ? 12 : W - 12 - pw2 // 걷기에서는 이동 버튼과 겹치지 않게 왼쪽
      Object.assign(previewEl.style, { width: `${pw2}px`, height: `${ph2}px`, left: `${px}px`, right: 'auto' })
      ;($('rs-preview-name') as HTMLElement).textContent = `미리보기 · ${pc.name}`
      {
        const x = px, y = 52 // CSS 기준 아래 → WebGL은 아래에서 위
        const fades = S.wallFades.map((f) => [f.mesh.visible, (f.mesh.material as THREE.MeshStandardMaterial).opacity] as const)
        setCutawayFor(pc)
        const gv = gizmoHelper.visible, grv = grid.visible
        helpers.visible = false; gizmoHelper.visible = false; grid.visible = false
        const clips = renderer.clippingPlanes
        renderer.clippingPlanes = [] // 미리보기 창은 단면 자르기와 상관없이 카메라 그대로
        renderer.setScissorTest(true)
        renderer.setScissor(x, y, pw2, ph2)
        renderer.setViewport(x, y, pw2, ph2)
        renderer.render(scene, threeCam(pc, 0, ar))
        renderer.setScissorTest(false)
        renderer.clippingPlanes = clips
        helpers.visible = true; gizmoHelper.visible = gv; grid.visible = grv
        S.wallFades.forEach((f, i) => { f.mesh.visible = fades[i][0]; setWallOpacity(f.mesh, fades[i][1]) })
      }
    }
  }
  requestAnimationFrame(frame)
}

/* ───── 시작: 이벤트 연결(원래 코드 순서대로) → 내보내기 연결 → 첫 화면 ───── */
initTheme()
initView()
initInput()
initWalk()
initCameras()
initPanels()
initActions()
initHome()
initDrawings()
initCad()
initHousing()
initScript()
initExport({ project: () => S.project, plan: () => S.plan, sel: () => S.sel, camById, floorName, grabCurrentView, models: () => modelsOn(S.detail) })
initDownloads()

rebuild()
resize()
setTool('select')
fit()
renderPanels()
requestAnimationFrame(frame)
// 앱을 열면 건물 목록부터 보여 준다(편집 화면은 그 뒤에 준비돼 있다). 주소 끝에 #edit를 붙이면 마지막 건물 편집으로 바로 간다
if (location.hash !== '#edit') openHome()
// 테스트용: 카메라 아이콘(몸통·공)의 화면 좌표
function camScreen(id: string) {
  const r = renderer.domElement.getBoundingClientRect()
  const out: Record<string, { x: number; y: number }> = {}
  helpers.children.forEach((o) => {
    const pk = o.userData.camPick as { id: string; part: string } | undefined
    if (!pk || pk.id !== id) return
    const v = o.getWorldPosition(new THREE.Vector3()).project(S.camera)
    out[pk.part] = { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }
  })
  return out
}
;(window as unknown as { __room: unknown }).__room = { get project() { return S.project }, get scene() { return scene }, get plan() { return S.plan }, get sel() { return S.sel }, get view() { return S.view }, openExport, select, lookThrough, camScreen, walkTo: (x: number, z: number, yawDeg: number, pitchRad = 0) => { persp.position.x = x; persp.position.z = z; S.yaw = THREE.MathUtils.degToRad(yawDeg); S.pitch = pitchRad; applyLook() }, interactNow: () => interact(), isSeated: () => !!S.seated, aimName: () => targetEl.textContent, setShadowType: (t: number) => { renderer.shadowMap.type = t as THREE.ShadowMapType; scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true }); renderer.shadowMap.needsUpdate = true }, arrive: (floorId: string, type: string) => {
    switchFloor(floorId); placeAtStairs(type)
    const f = stairOf(S.plan, type) ?? stairOf(S.plan)
    const ws = walkStart(S.plan)
    aim.setFromCamera(new THREE.Vector2(0, 0), persp); aim.far = 3000
    const h = aim.intersectObjects(world.children, true).find((x) => (x.object as THREE.Mesh).isMesh)
    const fwd = new THREE.Vector3(-Math.sin(S.yaw), 0, -Math.cos(S.yaw)); aim.set(persp.position.clone().setY(100), fwd); aim.far = 3000
    const hh = aim.intersectObjects(world.children, true).find((x) => (x.object as THREE.Mesh).isMesh)
    return { floor: floorId, type, hasStair: !!stairOf(S.plan, type), stair: f ? { x: f.x, y: f.y, rot: f.rot } : null, pos: { x: Math.round(persp.position.x), z: Math.round(persp.position.z) }, yawDeg: Math.round(THREE.MathUtils.radToDeg(S.yaw)), usedFallback: Math.hypot(persp.position.x - ws.x, persp.position.z - ws.y) < 2, wallAheadCm: hh ? Math.round(hh.distance) : null, lookHit: h ? { d: Math.round(h.distance), ref: (h.object.userData.ref as Ref | undefined)?.kind } : null }
  }, perf: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, meshes: (() => { let n = 0; scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) n++ }); return n })() }), setShadow: (on: boolean) => { renderer.shadowMap.enabled = on; sun.castShadow = on; scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true }) }, look: () => ({ yaw: S.yaw, pitch: S.pitch, pend: [S.lookDX, S.lookDY] }), screenOf: (fid: string) => { const g = world.getObjectByName(fid); if (!g) return null; const r = renderer.domElement.getBoundingClientRect(); const v = g.getWorldPosition(new THREE.Vector3()).setY(30).project(S.camera); return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height } }, gizmoAt: (axis: 'X' | 'Z', t: number) => { const o = gizmo.object; if (!o) return null; const c = o.getWorldPosition(new THREE.Vector3()); const u = gizmoPicker().children.find((h) => h.name === axis)?.scale.x ?? 0; const v = c.clone().add(axis === 'X' ? new THREE.Vector3(u * t, 0, 0) : new THREE.Vector3(0, 0, u * t)).project(S.camera); const r = renderer.domElement.getBoundingClientRect(); return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, unit: u } }, gizmoAxis: () => gizmo.axis, dbgGizmo: (x: number, y: number) => { const ev = { clientX: x, clientY: y } as PointerEvent; return { local: gizmoHitLocal(ev), ref: pick(ev), beats: bodyBeatsGizmo(ev), axis: gizmo.axis, sel: S.sel } }, screenAt: (x: number, y: number, h = 30) => { const r = renderer.domElement.getBoundingClientRect(); const v = new THREE.Vector3(x, h, y).project(S.camera); return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height } }, camPos: () => S.camera.position.toArray().map(Math.round), otherFloorsVisible: () => !!otherFloors?.visible, bounds: () => P.planBounds(S.plan), openHome, openBuilding, buildingId: () => S.buildingId, walkPos: () => ({ x: Math.round(persp.position.x), y: Math.round(persp.position.z), eye: Math.round(persp.position.y), ground: Math.round(S.floorH) }),
  section: () => ({ ...S.section, on: sectionOn(), capped: sectionCapped(), clips: renderer.clippingPlanes.length }), underlay: () => underlay(), pickMode: () => S.pick,
  cad: () => ({ on: S.cad, active: cadActive(), tool: S.tool, typed: S.typed, annos: S.plan.annos ?? [], worldVisible: world.visible }),
  // 모델: 켜짐 여부, 화면의 모델 메시 수·모델을 입은 가구 수, 그려 둔 미리보기 그림 수, 모아보기에서 보이는 가구
  // 시험용: 가구를 정한 자리에 바로 놓기 (자동 정렬 없이)
  put: (type: string, x: number, y: number, rot = 0) => { const t = furnitureTypeV2(type); if (!t) return null; const next = P.addFurniture(S.plan, type, x, y, t); const f = next.furniture[next.furniture.length - 1]; commit(rot ? P.updateFurniture(next, f.id, { rot }) : next); return f.id },
  // 시험용: 빈 층에 네모 방 하나 (비교 화면 만들기)
  freshRoom: (w: number, d: number) => { const r = addRoom(P.emptyPlan(), { x: 0, y: 0 }, { x: w, y: d }); commit({ ...r.plan, name: S.plan.name }); return r.added },
  models: () => { let meshes = 0; const furn = new Set<string>(); world.traverse((o) => { if (o.userData.model && o.visible) { meshes++; const r = o.userData.ref as { id?: string } | undefined; if (r?.id) furn.add(r.id) } }); return { on: modelsOn(S.detail), detail: S.detail, meshes, furniture: [...furn], thumbs: thumbsMade(), visible: quickVisible() } },
  housing: () => { let lamps = 0; world.traverse((o) => { if ((o as THREE.PointLight).isPointLight && (o as THREE.PointLight).intensity > 0) lamps++ }); const h = scene.children.find((o) => (o as THREE.HemisphereLight).isHemisphereLight) as THREE.HemisphereLight; return { tool: S.tool, roomStart: S.roomStart, typed: S.typed, tod: S.tod, hemi: h.intensity, sun: sun.intensity, lamps, bg: (scene.background as THREE.Color | null)?.getHexString() ?? null } },
  // 시험용: 지금 카메라, 화면 점의 물체, 가구 우클릭 메뉴 열기
  get camera() { return S.camera }, pickAt: (x: number, y: number) => pick({ clientX: x, clientY: y } as PointerEvent), openFurnMenu,
  doors: () => S.doorLeaves.map((d) => ({ x: Math.round(d.cx), y: Math.round(d.cz), open: Math.round(d.open * 100) / 100 })) }

