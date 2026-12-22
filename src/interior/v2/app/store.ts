// 프로젝트 바꾸기·되돌리기·고르기 (상태를 바꾸는 공통 동작)
import { createHistory } from '../../../undoManager.ts'
import type { Plan } from '../../Plan.ts'
import { type FurnitureV2 } from '../scene2.ts'
import * as PR from '../project.ts'
import type { Sel } from './types.ts'
import { S } from './state.ts'
import { kv } from './state.ts'
import { saveBuilding } from '../library.ts'
import { cloneCam, updateCamHelpers } from './cameras.ts'
import { applyHighlight, attachGizmo, rebuild } from './scene.ts'
import { renderPanels } from './panels.ts'
import { endWall, renderHint } from './input.ts'
import { fit } from './view.ts'
import { roomAt } from '../roomFloors.ts'
// 방 선택 id "x,y" → 점
export function roomSelPoint(id: string): { x: number; y: number } | null { const [x, y] = id.split(',').map(Number); return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null }

/* ───── 상태 ───── */

export let hist = createHistory<PR.Project>(S.project)
// 다른 건물을 열면 되돌리기 기록을 새로 시작한다(건물끼리 섞이지 않게)
export function resetHistory(p: PR.Project) { hist = createHistory<PR.Project>(p) }

export const syncPlan = () => { S.plan = PR.currentFloor(S.project).plan }
export const camById = (id: string) => S.project.cameras.find((c) => c.id === id)
export const floorName = (id: string) => S.project.floors.find((f) => f.id === id)?.name ?? '?'
export function commitProject(next: PR.Project) {
  if (!hist.commit(next)) return
  S.project = next
  syncPlan()
  if (S.sel && !findSel(S.sel)) S.sel = null
  changed()
}
export const commit = (next: Plan) => commitProject(PR.setFloorPlan(S.project, S.project.currentFloorId, next))
export function changed() {
  saveBuilding(kv, S.buildingId, S.project, Date.now()) // 건물 목록의 이 건물에 저장
  // 카메라로 보는 중이면 속성 변경·되돌리기를 조종 중인 사본에도 반영
  if (S.view === 'cam' && S.camView && !S.pilotDirty) { const c = camById(S.camView); if (c) S.pilot = cloneCam(c) }
  rebuild()
  renderPanels()
}
export function undo() { const p = hist.undo(); if (p) { S.project = p; syncPlan(); if (S.sel && !findSel(S.sel)) S.sel = null; changed() } }
export function redo() { const p = hist.redo(); if (p) { S.project = p; syncPlan(); if (S.sel && !findSel(S.sel)) S.sel = null; changed() } }
export function findSel(s: NonNullable<Sel>) {
  if (s.kind === 'furniture') return S.plan.furniture.find((f) => f.id === s.id) as FurnitureV2 | undefined
  if (s.kind === 'wall') return S.plan.walls.find((w) => w.id === s.id)
  if (s.kind === 'opening') return S.plan.openings.find((o) => o.id === s.id)
  if (s.kind === 'anno') return S.plan.annos?.find((a) => a.id === s.id)
  if (s.kind === 'room') { const at = roomSelPoint(s.id); const r = at && roomAt(S.plan, at); return r ? { ...r, at } : undefined }
  return camById(s.id)
}
export function select(s: Sel) { S.sel = s; applyHighlight(); attachGizmo(); updateCamHelpers(); renderPanels(); renderHint() }
// 층 바꾸기는 되돌리기 기록에 넣지 않는다 (보기 전환)
export function switchFloor(id: string) {
  S.project = PR.selectFloor(S.project, id)
  syncPlan(); S.sel = null; endWall()
  changed()
  fit()
}
