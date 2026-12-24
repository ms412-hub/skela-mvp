// 버튼·입력칸·키보드 동작
import type { Opening, Wall } from '../../Plan.ts'
import * as P from '../../Plan.ts'
import { walkStart } from '../../unityExport.ts'
import { findTemplate } from '../../templates.ts'
import { furnitureTypeV2 } from '../catalog2.ts'
import { type FurnitureV2 } from '../scene2.ts'
import { PRESETS, fitOrthoSpan, makeCamera, type Aspect, type OutFormat, type Preset, type SizeName, type VCamera } from '../camera.ts'
import * as PR from '../project.ts'
import type { Sel, Tool, View } from './types.ts'
import { S, AUTOPLACE_KEY } from './state.ts'
import { MOVE_SNAP, PILOT_ENABLED, SHUTTER_ENABLED } from './config.ts'
import { $, toast } from './dom.ts'
import { saveFile } from './files.ts'
import { openExport } from './exporter.ts'
import { openFile } from './fileDialog.ts'
import { endRoom, endWall, renderHint, roomKey, setTool } from './input.ts'
import { toggleQuick } from './housingUi.ts'
import { cancelDraft, draftStart, hasDraft, typedKey } from './cadView.ts'
import { camById, commit, commitProject, findSel, redo, roomSelPoint, select, switchFloor, undo } from './store.ts'
import { colorForTex, colorForWallTex, roomAt, roomFloorOf, roomWallOf, setRoomFloor, setRoomWall } from '../roomFloors.ts'
import { fit, setView } from './view.ts'
import { attachGizmo, isLocked, normDeg, rebuild } from './scene.ts'
import { renderPanels } from './panels.ts'
import { fname } from './labels.ts'
import { commitPilotSoon, goToCameraFloor, grabCurrentView, lookThrough, newCamera, pilotZoom, setPreview, shoot } from './cameras.ts'
import { fpsEl, root, viewEl } from './elements.ts'
import { faceHouse, interact, keys, mouseLocked, padHeld, placeAtStairs, toggleFullscreen } from './walk.ts'
import type { RoofKind } from '../roof.ts'
import { withoutExteriorDoors } from '../house.ts'
import { alignToNeighbors, findFreeSpot } from '../placement.ts'
import { isFloorTex, isWallTex, floorTexOf, wallTexOf, exteriorTexOf, pickSurface, FLOOR_SUGGEST, WALL_SUGGEST } from '../surfaces.ts'
const TEX_COLOR_TIP = '재질에 어울리는 색으로 같이 바꿨어요. 색은 아래에서 다시 고를 수 있어요.'

/* ───── 동작 ───── */
export function addFurniture(type: string) {
  const t = furnitureTypeV2(type)
  if (!t || S.stack) return
  const b = P.planBounds(S.plan), n = S.plan.furniture.length
  const x = P.snapTo((b.x0 + b.x1) / 2 + ((n % 3) - 1) * 30, MOVE_SNAP), y = P.snapTo((b.y0 + b.y1) / 2 + (n % 2 ? 30 : -30), MOVE_SNAP)
  let next = P.addFurniture(S.plan, type, x, y, t)
  // 다른 가구·벽과 겹치지 않는 가까운 빈 자리에 넣는다(없으면 가운데에 그대로)
  const nf = next.furniture[next.furniture.length - 1]
  const spot = S.autoPlace ? findFreeSpot(S.plan, nf) : null
  if (spot && (spot.x !== nf.x || spot.y !== nf.y)) next = P.updateFurniture(next, nf.id, spot)
  setTool('select')
  commit(next)
  select({ kind: 'furniture', id: next.furniture[next.furniture.length - 1].id })
  toast(`${t.name}을(를) 넣었어요.`)
}

export function act(a: string) {
  if (a === 'addfloor') { commitProject(PR.addFloor(S.project)); select(null); fit(); toast('새 층을 만들었어요. 아래층 벽·문·창문을 복사했어요.'); return }
  if (a === 'stack') { S.stack = !S.stack; if (S.stack && S.view !== '3d') setView('3d'); select(null); rebuild(); fit(); renderPanels(); return }
  if (!S.sel) return
  const s = S.sel
  if (s.kind === 'camera') {
    const c = camById(s.id)
    if (!c) return
    if (a === 'del') { S.sel = null; commitProject(PR.removeCamera(S.project, c.id)); return }
    if (a === 'camlook') { lookThrough(c.id); return }
    if (a === 'campreview') { setPreview(!S.previewOn); return }
    if (a === 'camgrab') { const nc = { ...c, pos: { ...c.pos }, target: { ...c.target }, floorId: S.project.currentFloorId }; grabCurrentView(nc); commitProject(PR.upsertCamera(S.project, nc)); toast('지금 화면 시점을 카메라에 담았어요.'); return }
    if (a === 'camfit') {
      const fl = S.project.floors.find((f) => f.id === c.floorId)
      const room = P.planBounds(fl ? fl.plan : S.plan)
      const fresh = makeCamera(c.preset, c.id, c.name, c.floorId, room, c.aspect, 250, walkStart(fl ? fl.plan : S.plan))
      commitProject(PR.upsertCamera(S.project, { ...fresh, projection: c.projection, output: c.output, cutaway: c.cutaway }))
      return
    }
    if (a === 'camexport') { openExport('image', c.id); return }
    return
  }
  if (s.kind === 'room') {
    // 방 바닥·벽: 되돌리기는 하나씩, 지우기(Delete)는 둘 다 층과 같게
    const at = roomSelPoint(s.id)
    if (!at) return
    if (a === 'roomreset') commit(setRoomFloor(S.plan, at, null))
    if (a === 'roomwallreset') commit(setRoomWall(S.plan, at, null))
    if (a === 'del') commit(setRoomWall(setRoomFloor(S.plan, at, null), at, null)) // 지우기: 바닥·벽 모두 층과 같게
    return
  }
  if (a === 'del') {
    if (s.kind === 'furniture' && isLocked(s.id)) return
    const next = s.kind === 'furniture' ? P.removeFurniture(S.plan, s.id) : s.kind === 'wall' ? P.removeWall(S.plan, s.id) : s.kind === 'anno' ? P.removeAnno(S.plan, s.id) : P.removeOpening(S.plan, s.id)
    S.sel = null
    commit(next)
    return
  }
  if (s.kind === 'furniture') {
    const f = findSel(s) as FurnitureV2
    if (a === 'rot90' && !f.locked) commit(P.updateFurniture(S.plan, f.id, { rot: normDeg(f.rot + 90) }))
    if (a === 'rot45' && !f.locked) commit(P.updateFurniture(S.plan, f.id, { rot: normDeg(f.rot + 45) }))
    if (a === 'flip' && !f.locked) commit(P.updateFurniture(S.plan, f.id, { flip: !f.flip } as Partial<FurnitureV2>))
    if (a === 'align' && !f.locked) {
      const r = alignToNeighbors(S.plan, f)
      if (!r) { toast('맞출 만한 가까운 가구·벽이 없거나, 맞추면 겹쳐요.'); return }
      commit(P.updateFurniture(S.plan, f.id, { x: r.f.x, y: r.f.y, rot: r.f.rot }))
      const n = r.to.kind === 'furniture' ? S.plan.furniture.find((q) => q.id === r.to.id) as FurnitureV2 | undefined : null
      toast(n ? `${fname(n)}에 맞춰 방향과 줄을 맞췄어요.` : '가까운 벽 방향에 맞췄어요.')
    }
    if (a === 'lock') { commit(P.updateFurniture(S.plan, f.id, { locked: !f.locked } as Partial<FurnitureV2>)); toast(f.locked ? '잠금을 풀었어요.' : '잠갔어요. 옮기기·돌리기·삭제가 막혀요.') }
    if (a === 'dup') {
      const next = P.addFurniture(S.plan, f.type, f.x + 30, f.y + 30, f)
      const id = next.furniture[next.furniture.length - 1].id
      commit(P.updateFurniture(next, id, { rot: f.rot }))
      select({ kind: 'furniture', id })
    }
    if (a === 'sprite') openExport('sprite')
  }
  if (s.kind === 'wall' && (a === 'adddoor' || a === 'addwin')) {
    const next = P.addOpening(S.plan, s.id, 0.5, a === 'adddoor' ? 'door' : 'window')
    if (next === S.plan) { toast('벽 가운데에 이미 문이나 창문이 있어요.'); return }
    commit(next)
    select({ kind: 'opening', id: next.openings[next.openings.length - 1].id })
  }
}

export function onField(id: string, raw: string, checked: boolean) {
  const v = Number(raw)
  if (id === 'pj-name') return commitProject({ ...S.project, name: raw.trim() || S.project.name })
  if (id === 'fl-name') { const n = PR.renameFloor(S.project, S.project.currentFloorId, raw); if (n === S.project) { toast('비었거나 다른 층과 같은 이름이에요.'); renderPanels() } else commitProject(n); return }
  if (id === 'pj-gap') return Number.isFinite(v) && commitProject({ ...S.project, floorGap: Math.max(200, v) })
  if (id === 'p-floor') return commit({ ...S.plan, floorColor: raw })
  if (id === 'p-wall') return commit({ ...S.plan, wallColor: raw })
  if (id === 'pj-ext') return commitProject({ ...S.project, exteriorColor: raw })
  // 재질을 바꾸면 어울리는 색도 같이 (같은 재질을 다시 누르면 그대로)
  if (id === 'p-floortex' && isFloorTex(raw)) {
    const cur = floorTexOf(S.plan); if (raw === cur) return
    const v = pickSurface({ tex: cur, color: S.plan.floorColor }, raw, FLOOR_SUGGEST)
    commit({ ...S.plan, floorTex: v.tex, floorColor: v.color }); toast(TEX_COLOR_TIP); return
  }
  if (id === 'p-walltex' && isWallTex(raw)) {
    const cur = wallTexOf(S.plan); if (raw === cur) return
    const v = pickSurface({ tex: cur, color: S.plan.wallColor }, raw, WALL_SUGGEST)
    commit({ ...S.plan, wallTex: v.tex, wallColor: v.color }); toast(TEX_COLOR_TIP); return
  }
  if (id === 'pj-exttex' && isWallTex(raw)) {
    const cur = exteriorTexOf(S.project); if (raw === cur) return
    const v = pickSurface({ tex: cur, color: PR.exteriorColor(S.project) }, raw, WALL_SUGGEST)
    commitProject({ ...S.project, exteriorTex: v.tex, exteriorColor: v.color }); toast(TEX_COLOR_TIP); return
  }
  if (id === 'pj-roof') return commitProject({ ...S.project, roof: { kind: raw as RoofKind, color: S.project.roof?.color ?? '#6b4a3a' } })
  if (id === 'pj-roofc') return commitProject({ ...S.project, roof: { kind: S.project.roof?.kind ?? 'gable', color: raw } })
  const s = S.sel
  if (!s) return
  if (s.kind === 'room') {
    const at = roomSelPoint(s.id), r = at && roomAt(S.plan, at)
    if (!at || !r) return
    const cur = roomFloorOf(S.plan, r.idx)
    if (id === 'r-tex') return commit(setRoomFloor(S.plan, at, raw === 'same' ? null : isFloorTex(raw) ? { tex: raw, color: colorForTex(S.plan, cur, raw) } : { tex: cur.tex, color: cur.color }))
    if (id === 'r-color' && /^#[0-9a-f]{6}$/i.test(raw)) return commit(setRoomFloor(S.plan, at, { tex: cur.tex, color: raw }))
    const cw = roomWallOf(S.plan, r.idx)
    if (id === 'rw-tex') return commit(setRoomWall(S.plan, at, raw === 'same' ? null : isWallTex(raw) ? { tex: raw, color: colorForWallTex(S.plan, cw, raw) } : { tex: cw.tex, color: cw.color }))
    if (id === 'rw-color' && /^#[0-9a-f]{6}$/i.test(raw)) return commit(setRoomWall(S.plan, at, { tex: cw.tex, color: raw }))
    return
  }
  if (s.kind === 'camera') {
    const c = camById(s.id)
    if (!c) return
    const nc: VCamera = { ...c, pos: { ...c.pos }, target: { ...c.target }, output: { ...c.output } }
    if (id === 'c-name') { const name = raw.trim().slice(0, 30); if (!name || S.project.cameras.some((q) => q.id !== c.id && q.name === name)) { toast('비었거나 다른 카메라와 같은 이름이에요.'); renderPanels(); return } nc.name = name }
    if (id === 'c-proj') {
      nc.projection = raw as VCamera['projection']
      if (nc.projection === 'orthographic') nc.orthoSpan = fitOrthoSpan(nc, P.planBounds(S.plan))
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
    commitProject(PR.upsertCamera(S.project, nc))
    if (S.view === 'cam' && S.camView === c.id) ($('rs-frame-name') as HTMLElement).textContent = `${nc.name} · ${PRESETS[nc.preset].label} · ${nc.aspect}`
    return
  }
  if (s.kind === 'furniture') {
    const f = findSel(s) as FurnitureV2
    if (id === 'f-color') return commit(P.updateFurniture(S.plan, s.id, { color: raw }))
    if (id === 'f-visible') return commit(P.updateFurniture(S.plan, s.id, { visible: checked } as Partial<FurnitureV2>))
    if (id === 'f-locked') return commit(P.updateFurniture(S.plan, s.id, { locked: checked } as Partial<FurnitureV2>))
    if (id === 'f-exportable') return commit(P.updateFurniture(S.plan, s.id, { exportable: checked } as Partial<FurnitureV2>))
    if (f.locked && /^f-(x|y|rot)$/.test(id)) { toast('잠긴 가구예요.'); renderPanels(); return }
    if (!Number.isFinite(v)) return renderPanels()
    const map: Record<string, Partial<FurnitureV2>> = { 'f-w': { w: Math.max(5, v) }, 'f-d': { d: Math.max(5, v) }, 'f-h': { h: Math.max(1, v) }, 'f-rot': { rot: normDeg(v) }, 'f-x': { x: v }, 'f-y': { y: v } }
    if (map[id]) commit(P.updateFurniture(S.plan, s.id, map[id]))
  } else if (s.kind === 'wall') {
    if (!Number.isFinite(v)) return renderPanels()
    const w = findSel(s) as Wall
    if (id === 'w-len') { const len = Math.max(P.MIN_WALL, v), cur = P.wallLength(w); commit(P.updateWall(S.plan, w.id, { b: { x: Math.round(w.a.x + ((w.b.x - w.a.x) / cur) * len), y: Math.round(w.a.y + ((w.b.y - w.a.y) / cur) * len) } })) }
    if (id === 'w-h') commit(P.updateWall(S.plan, w.id, { height: Math.max(50, v) }))
    if (id === 'w-t') commit(P.updateWall(S.plan, w.id, { thickness: Math.max(2, v) }))
  } else if (s.kind === 'anno') {
    if (id === 'an-text') { const t = raw.trim().slice(0, 60); if (!t) { toast('글씨가 비었어요.'); renderPanels(); return } return commit(P.updateAnno(S.plan, s.id, { text: t })) }
    if (!Number.isFinite(v)) return renderPanels()
    if (id === 'an-size') return commit(P.updateAnno(S.plan, s.id, { size: Math.min(300, Math.max(5, v)) }))
    if (id === 'an-off') return commit(P.updateAnno(S.plan, s.id, { off: v }))
  } else if (s.kind === 'opening') {
    if (!Number.isFinite(v)) return renderPanels()
    const map: Record<string, Partial<Opening>> = { 'o-w': { width: Math.max(30, v) }, 'o-h': { height: Math.max(30, v) }, 'o-sill': { sill: Math.max(0, v) }, 'o-t': { t: v } }
    if (!map[id]) return
    const next = P.updateOpening(S.plan, s.id, map[id])
    if (next === S.plan) { toast('다른 문·창문과 겹쳐서 바꿀 수 없어요.'); renderPanels(); return }
    commit(next)
  }
}

// 자동 정렬 켬/끔 (버튼, A 키)
export function toggleAutoPlace() {
  S.autoPlace = !S.autoPlace
  try { localStorage.setItem(AUTOPLACE_KEY, S.autoPlace ? 'on' : 'off') } catch { /* 기억 못 해도 지금은 바뀐다 */ }
  renderPanels()
  toast(S.autoPlace ? '자동 정렬을 켰어요. 가구가 벽에 붙고 서로 겹치지 않게 놓여요.' : '자동 정렬을 껐어요. 가구를 손으로 자유롭게 놓아요.')
}

// 저장·불러오기 창에 넘기는 연결: 새 프로젝트로 바꾸면 고른 것·쌓아 보기를 풀고 화면을 맞춘다
const fileCtx = { project: () => S.project, replaceProject: (p: PR.Project) => { S.sel = null; S.stack = false; commitProject(p); fit() } }

// 이벤트 연결 같은 시작 작업: main.ts가 원래 순서대로 부른다
export function initActions() {
  
  root.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button')
    if (!t) return
    const d = t.dataset
    if (d.view) { if (S.stack && d.view !== '3d') { S.stack = false; rebuild() } setView(d.view as View) }
    else if (d.tool) setTool(d.tool as Tool)
    else if ('autoplace' in d) toggleAutoPlace()
    else if (d.gizmo) { const m = d.gizmo as 'translate' | 'rotate'; S.gizmoOn = !(S.gizmoOn && S.gizmoMode === m); S.gizmoMode = m; attachGizmo(); renderPanels() }
    else if (d.add) addFurniture(d.add)
    else if (d.newcam) newCamera(d.newcam as Preset | 'current')
    else if (d.floor) { const wasStack = S.stack; S.stack = false; if (S.view === 'cam') setView('3d'); if (d.floor !== S.project.currentFloorId || wasStack) switchFloor(d.floor); if (S.view === 'walk') placeAtStairs() }
    else if (d.floorup) commitProject(PR.moveFloor(S.project, d.floorup, 1))
    else if (d.floordown) commitProject(PR.moveFloor(S.project, d.floordown, -1))
    else if (d.floordup) { commitProject(PR.duplicateFloor(S.project, d.floordup)); select(null) }
    else if (d.floordel) {
      if (S.project.floors.length <= 1) return
      const f = S.project.floors.find((x) => x.id === d.floordel)
      if (!t.dataset.confirm) { t.dataset.confirm = '1'; t.textContent = '?'; toast(`${f?.name ?? ''}을(를) 지우려면 ✕를 한 번 더 누르세요. 되돌리기로 되살릴 수 있어요.`); setTimeout(() => { if (t.isConnected) { delete t.dataset.confirm; t.textContent = '✕' } }, 3000); return }
      S.sel = null
      commitProject(PR.removeFloor(S.project, d.floordel))
    }
    else if (d.pick) {
      const [kind, id] = d.pick.split(':')
      if (kind === 'camera') goToCameraFloor(id)
      setTool('select')
      select({ kind: kind as NonNullable<Sel>['kind'], id })
    }
    else if (d.sw && d.val) onField(d.sw, d.val, false) // 재질 그림 버튼
    else if (d.act) act(d.act)
    else if (t.id === 'rs-undo') undo()
    else if (t.id === 'rs-redo') redo()
    else if (t.id === 'rs-fit') fit()
    else if (t.id === 'rs-file') openFile(fileCtx)
    else if (t.id === 'rs-export') openExport('image')
    else if (t.id === 'rs-shot') shoot()
    else if (t.id === 'rs-shotsave') { if (S.lastShot) saveFile(S.lastShot.blob, S.lastShot.name) }
    else if (d.zoom) { pilotZoom(Number(d.zoom)); commitPilotSoon() }
  })
  $('rs-right').addEventListener('change', (e) => { const t = e.target as HTMLInputElement; if (t.id) onField(t.id, t.value, t.checked) })
  $('rs-template').addEventListener('change', (e) => {
    const s = e.target as HTMLSelectElement
    const t = findTemplate(s.value)
    s.value = ''
    if (!t || S.stack) return
    S.sel = null
    setTool('select')
    // 2층 이상에 템플릿을 넣을 때는 바깥 현관문을 빼고 벽으로 둔다(밖으로 나가는 문은 1층에만)
    const upper = S.project.floors.findIndex((f) => f.id === S.project.currentFloorId) > 0
    const built = { ...t.build(), name: PR.currentFloor(S.project).name }
    commit(upper ? withoutExteriorDoors(built) : built)
    fit()
    toast(`이 층을 ${t.name}(으)로 바꿨어요.${upper ? ' 윗층이라 현관문은 벽으로 뒀어요.' : ''} 되돌리기로 돌아갈 수 있어요.`)
  })
  
  window.addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement).tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.querySelector('.rs-modal, .rs-home:not([hidden])')) return
    const k = e.key.toLowerCase()
    if (!e.ctrlKey && !e.metaKey && !e.altKey && roomKey(e)) return // 방 도구에서 크기 숫자
    if (!e.ctrlKey && !e.metaKey && !e.altKey && typedKey(e)) return // 그리는 중 숫자로 길이
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return }
    if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); return }
    if (S.view === 'walk') {
      if (k === ' ' && SHUTTER_ENABLED) { e.preventDefault(); shoot(); return }
      if (k === 'f' && !e.repeat) { e.preventDefault(); interact(); return }
      if (k === 'g' && !e.repeat) { e.preventDefault(); toggleFullscreen(); return }
      if (k === 'h' && !e.repeat) { e.preventDefault(); faceHouse(); return }
      if (k === 'p' && !e.repeat) { S.fpsOn = !S.fpsOn; fpsEl.hidden = !S.fpsOn; return } // 화면 부드러움 확인용 FPS 표시
      if (['w', 'a', 's', 'd', 'q', 'e', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { keys.add(k); e.preventDefault() }
      if (k === 'escape') { if (mouseLocked() || document.fullscreenElement) return; setView('3d') } // 마우스 잠금·전체화면 해제는 브라우저가 처리
      return
    }
    if (S.view === 'cam') {
      if (k === 'escape') { setView('3d'); return }
      if (!PILOT_ENABLED) return
      if (k === ' ') { e.preventDefault(); shoot(); return }
      if (['w', 'a', 's', 'd', 'q', 'e', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { keys.add(k); e.preventDefault() }
      if (k === '+' || k === '=') { pilotZoom(1); commitPilotSoon() }
      if (k === '-') { pilotZoom(-1); commitPilotSoon() }
      return
    }
    if (k === ' ' && S.view !== 'plan' && SHUTTER_ENABLED) { e.preventDefault(); shoot(); return }
    if (k === 'escape') { if (S.roomStart) endRoom(); else if (S.wallStart) endWall(); else if (draftStart() || S.typed || hasDraft()) { cancelDraft(); renderHint() } else if (S.tool !== 'select') setTool('select'); else select(null) }
    else if (k === 'delete' || k === 'backspace') { if (S.sel) { e.preventDefault(); act('del') } }
    else if (k === 'v') setTool('select')
    else if (k === 'l') setTool('wall')
    else if (k === 'm') setTool('room')
    else if (k === 'q') toggleQuick()
    else if (k === 'o') setTool('door')
    else if (k === 'n') setTool('window')
    else if (k === 'd') setTool('dim')
    else if (k === 't') setTool('text')
    else if (k === 'k') setTool('line')
    else if (k === 'w') { S.gizmoOn = true; S.gizmoMode = 'translate'; attachGizmo(); renderPanels() }
    else if (k === 'e') { S.gizmoOn = true; S.gizmoMode = 'rotate'; attachGizmo(); renderPanels() }
    else if (k === 'a' && !e.ctrlKey && !e.metaKey) toggleAutoPlace()
  else if (k === 'r') act('rot90')
    else if (k === 'f') fit()
  })
  window.addEventListener('keyup', (e) => { keys.delete(e.key.toLowerCase()); if (S.view === 'cam') commitPilotSoon() })
  viewEl.addEventListener('wheel', (e) => {
    if (S.view !== 'cam' || !PILOT_ENABLED) return
    e.preventDefault()
    pilotZoom(e.deltaY < 0 ? 1 : -1)
    commitPilotSoon()
  }, { passive: false })
  window.addEventListener('blur', () => { keys.clear(); padHeld.clear() })
}

