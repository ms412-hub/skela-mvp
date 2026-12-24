// 방마다 다른 바닥·벽 (화면 API 없음, 단독 테스트 가능)
// 방은 벽으로 둘러싸인 곳을 자동으로 찾는다(cad.ts). 방에 이름표가 없어서, 방 안의 한 점으로 그 방을 가리킨다.
import type { Plan, Vec } from '../Plan.ts'
import { findRooms, roomIndexAt } from './cad.ts'
import { FLOOR_SUGGEST, MAX_ROOM_FLOORS, WALL_SUGGEST, floorTexOf, wallTexOf, type FloorTex, type RoomFloor, type RoomWall, type WallTex } from './surfaces.ts'

type Key = 'roomFloors' | 'roomWalls'
function surfMap<T extends { at: Vec }>(plan: Plan, list: T[] | undefined): Map<number, T> {
  const m = new Map<number, T>()
  for (const r of list ?? []) { const i = roomIndexAt(plan, r.at); if (i >= 0) m.set(i, r) }
  return m
}
// 점이 든 방의 값을 정하기 (null: 층과 같게 되돌리기). 같은 방의 예전 값은 지운다. 방 밖이면 그대로
function setSurf(plan: Plan, key: Key, at: Vec, v: { tex: string; color: string } | null): Plan {
  const idx = roomIndexAt(plan, at)
  if (idx < 0) return plan
  const list = (plan[key] ?? []) as { at: Vec }[]
  const rest = list.filter((r) => roomIndexAt(plan, r.at) !== idx)
  const next = v ? [...rest, { at: { x: Math.round(at.x), y: Math.round(at.y) }, tex: v.tex, color: v.color }].slice(-MAX_ROOM_FLOORS) : rest
  const base: Plan = { ...plan }
  delete base[key]
  return next.length ? ({ ...base, [key]: next } as Plan) : base
}

/* ───── 바닥 ───── */
// 방 번호 → 그 방에 정한 바닥 (같은 방에 여러 개면 나중 것)
export const roomFloorMap = (plan: Plan): Map<number, RoomFloor> => surfMap(plan, plan.roomFloors)
// 이 방의 바닥: 따로 정했으면 그것, 아니면 층 바닥
export function roomFloorOf(plan: Plan, idx: number): { tex: FloorTex; color: string; own: boolean } {
  const r = roomFloorMap(plan).get(idx)
  return r ? { tex: r.tex, color: r.color, own: true } : { tex: floorTexOf(plan), color: plan.floorColor, own: false }
}
export const setRoomFloor = (plan: Plan, at: Vec, v: { tex: FloorTex; color: string } | null): Plan => setSurf(plan, 'roomFloors', at, v)
// 재질을 바꿀 때 색: 지금 색이 층 바닥색이거나 전 재질의 추천색이면(=직접 안 고름) 새 재질의 추천색으로, 아니면 그대로
export function colorForTex(plan: Plan, cur: { tex: FloorTex; color: string }, tex: FloorTex): string {
  const c = cur.color.toLowerCase()
  return c === plan.floorColor.toLowerCase() || c === FLOOR_SUGGEST[cur.tex] ? FLOOR_SUGGEST[tex] : cur.color
}

/* ───── 벽 (그 방 쪽 벽 면) ───── */
export const roomWallMap = (plan: Plan): Map<number, RoomWall> => surfMap(plan, plan.roomWalls)
export function roomWallOf(plan: Plan, idx: number): { tex: WallTex; color: string; own: boolean } {
  const r = roomWallMap(plan).get(idx)
  return r ? { tex: r.tex, color: r.color, own: true } : { tex: wallTexOf(plan), color: plan.wallColor, own: false }
}
export const setRoomWall = (plan: Plan, at: Vec, v: { tex: WallTex; color: string } | null): Plan => setSurf(plan, 'roomWalls', at, v)
export function colorForWallTex(plan: Plan, cur: { tex: WallTex; color: string }, tex: WallTex): string {
  const c = cur.color.toLowerCase()
  return c === plan.wallColor.toLowerCase() || c === WALL_SUGGEST[cur.tex] ? WALL_SUGGEST[tex] : cur.color
}

// 벽 상자의 한쪽 면(side: +1은 상자 +z 면)을 따라 어느 방에 닿는지 나눈다.
// s: 상자 가운데에서 벽 방향으로 잰 거리(cm). 벽 속·집 밖 자리는 옆 자리의 방으로 채워서 모서리까지 빈틈이 없게 한다
export type SideRun = { s0: number; s1: number; idx: number }
export function wallSideRuns(plan: Plan, box: { cx: number; cz: number; w: number; d: number; rotDeg: number }, side: 1 | -1): SideRun[] {
  const a = (box.rotDeg * Math.PI) / 180, ux = Math.cos(a), uz = Math.sin(a), nx = -Math.sin(a) * side, nz = Math.cos(a) * side
  const off = box.d / 2 + 20, n = Math.max(2, Math.ceil(box.w / 5)), step = box.w / n
  const ids: number[] = []
  for (let i = 0; i < n; i++) {
    const s = -box.w / 2 + (i + 0.5) * step
    ids.push(roomIndexAt(plan, { x: box.cx + ux * s + nx * off, y: box.cz + uz * s + nz * off }))
  }
  if (ids.every((i) => i < 0)) return []
  for (let i = 1; i < n; i++) if (ids[i] < 0) ids[i] = ids[i - 1]
  for (let i = n - 2; i >= 0; i--) if (ids[i] < 0) ids[i] = ids[i + 1]
  const out: SideRun[] = []
  let start = 0
  for (let i = 1; i <= n; i++) {
    if (i < n && ids[i] === ids[start]) continue
    out.push({ s0: start === 0 ? -box.w / 2 : -box.w / 2 + start * step, s1: i === n ? box.w / 2 : -box.w / 2 + i * step, idx: ids[start] })
    start = i
  }
  return out
}

// 선택용: 방 안의 점 → 방 정보
export function roomAt(plan: Plan, at: Vec): { idx: number; name: string; area: number } | null {
  const idx = roomIndexAt(plan, at)
  if (idx < 0) return null
  const r = findRooms(plan)[idx]
  return r ? { idx, name: r.name, area: r.area } : null
}
