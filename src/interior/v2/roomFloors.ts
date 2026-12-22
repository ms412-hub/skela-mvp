// 방마다 다른 바닥 (화면 API 없음, 단독 테스트 가능)
// 방은 벽으로 둘러싸인 곳을 자동으로 찾는다(cad.ts). 방에 이름표가 없어서, 방 안의 한 점으로 그 방을 가리킨다.
import type { Plan, Vec } from '../Plan.ts'
import { findRooms, roomIndexAt } from './cad.ts'
import { FLOOR_SUGGEST, MAX_ROOM_FLOORS, floorTexOf, type FloorTex, type RoomFloor } from './surfaces.ts'

// 방 번호 → 그 방에 정한 바닥 (같은 방에 여러 개면 나중 것)
export function roomFloorMap(plan: Plan): Map<number, RoomFloor> {
  const m = new Map<number, RoomFloor>()
  for (const r of plan.roomFloors ?? []) { const i = roomIndexAt(plan, r.at); if (i >= 0) m.set(i, r) }
  return m
}
// 이 방의 바닥: 따로 정했으면 그것, 아니면 층 바닥
export function roomFloorOf(plan: Plan, idx: number): { tex: FloorTex; color: string; own: boolean } {
  const r = roomFloorMap(plan).get(idx)
  return r ? { tex: r.tex, color: r.color, own: true } : { tex: floorTexOf(plan), color: plan.floorColor, own: false }
}
// 점이 든 방의 바닥을 정하기 (null: 층 바닥과 같게 되돌리기). 방 밖이면 그대로
export function setRoomFloor(plan: Plan, at: Vec, v: { tex: FloorTex; color: string } | null): Plan {
  const idx = roomIndexAt(plan, at)
  if (idx < 0) return plan
  const rest = (plan.roomFloors ?? []).filter((r) => roomIndexAt(plan, r.at) !== idx)
  const next = v ? [...rest, { at: { x: Math.round(at.x), y: Math.round(at.y) }, tex: v.tex, color: v.color }].slice(-MAX_ROOM_FLOORS) : rest
  const { roomFloors: _old, ...base } = plan
  return next.length ? { ...base, roomFloors: next } : base
}
// 선택용: 방 안의 점 → 방 정보
export function roomAt(plan: Plan, at: Vec): { idx: number; name: string; area: number } | null {
  const idx = roomIndexAt(plan, at)
  if (idx < 0) return null
  const r = findRooms(plan)[idx]
  return r ? { idx, name: r.name, area: r.area } : null
}
// 재질을 바꿀 때 색: 지금 색이 층 바닥색이거나 전 재질의 추천색이면(=직접 안 고름) 새 재질의 추천색으로, 아니면 그대로
export function colorForTex(plan: Plan, cur: { tex: FloorTex; color: string }, tex: FloorTex): string {
  const c = cur.color.toLowerCase()
  return c === plan.floorColor.toLowerCase() || c === FLOOR_SUGGEST[cur.tex] ? FLOOR_SUGGEST[tex] : cur.color
}
