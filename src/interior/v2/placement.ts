// 가구 놓기 규칙: 벽에 붙기, 겹침 판정, 빈 자리 찾기 (화면 없는 순수 계산, 단위 cm)
// 좌표: 평면 x 오른쪽 +, y 아래쪽 +. 가구의 폭(w)은 로컬 x, 깊이(d)는 로컬 z. 회전 rot(도)일 때
//   로컬 x → (cos r, sin r), 로컬 z(앞) → (-sin r, cos r). 뒷면(-z)이 벽을 보게 붙인다.
import type { Furniture, Plan, Wall } from '../Plan.ts'
import { furnitureTypeV2, kenneyWithRole } from './catalog2.ts'
import { isOutside } from './house.ts'

// 바닥에 까는 것: 무엇과도 겹쳐도 된다
export const FLOOR_ITEMS = new Set(['tile', 'floortile', 'rug', ...kenneyWithRole('floor')])
// 벽에 붙여 쓰는 가구: 벽 가까이 가져가면 뒷면이 벽에 붙고 방향이 맞춰진다
export const WALL_ITEMS = new Set(['bed', 'sofa', 'desk', 'wardrobe', 'bookshelf', 'counter', 'fridge', 'tv', 'toilet', 'basin', 'bathtub', 'upper', 'tallcab', 'washer', 'dryer', 'rack', 'vanity', 'dresser', 'mirror', 'stairs', 'stairsdown', ...kenneyWithRole('wall')])
// 의자류는 탁자류 밑으로 밀어 넣을 수 있다
const SEATS = new Set(['chair', 'stool', 'ottoman', ...kenneyWithRole('seat')])
const TABLES = new Set(['dining', 'desk', 'table', 'island', 'vanity', 'counter', ...kenneyWithRole('table'), 'k_desk', 'k_deskCorner'])

export const SNAP_DIST = 25 // 벽에서 이 거리 안이면 붙는다
const EPS = 1 // 맞닿은 것은 겹침으로 치지 않는다

type Rect = { cx: number; cy: number; hw: number; hd: number; rot: number }
const rad = (d: number) => (d * Math.PI) / 180
export const footprint = (f: Furniture): Rect => ({ cx: f.x, cy: f.y, hw: f.w / 2, hd: f.d / 2, rot: f.rot })
const wallRect = (w: Wall): Rect => ({ cx: (w.a.x + w.b.x) / 2, cy: (w.a.y + w.b.y) / 2, hw: Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) / 2, hd: w.thickness / 2, rot: (Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x) * 180) / Math.PI })

// 돌아간 직사각형 둘이 겹치는지 (분리축 판정). shrink만큼 줄여서 본다
export function rectsOverlap(a: Rect, b: Rect, shrink = EPS): boolean {
  const axes: [number, number][] = []
  for (const r of [a, b]) { const c = Math.cos(rad(r.rot)), s = Math.sin(rad(r.rot)); axes.push([c, s], [-s, c]) }
  const ext = (r: Rect, ax: [number, number]) => {
    const c = Math.cos(rad(r.rot)), s = Math.sin(rad(r.rot))
    return Math.max(0, r.hw - shrink) * Math.abs(c * ax[0] + s * ax[1]) + Math.max(0, r.hd - shrink) * Math.abs(-s * ax[0] + c * ax[1])
  }
  const dx = b.cx - a.cx, dy = b.cy - a.cy
  return axes.every((ax) => Math.abs(dx * ax[0] + dy * ax[1]) < ext(a, ax) + ext(b, ax))
}

// 가구가 차지하는 높이 범위: 매달린 조명·벽에 거는 상부장은 바닥에서 떠 있다
export function verticalRange(f: Furniture): [number, number] {
  const t = furnitureTypeV2(f.type)
  if (!t || !t.boxes.length) return [0, f.h]
  const sh = f.h / t.h
  return [Math.max(0, Math.min(...t.boxes.map((b) => b.y)) * sh), f.h]
}

const pairAllowed = (a: Furniture, b: Furniture) => (SEATS.has(a.type) && TABLES.has(b.type)) || (SEATS.has(b.type) && TABLES.has(a.type))

// f와 겹치는 가구·벽 (f 자신과 바닥 깔개는 뺀다)
export function blockers(plan: Plan, f: Furniture): { furniture: string[]; walls: string[] } {
  const out = { furniture: [] as string[], walls: [] as string[] }
  if (FLOOR_ITEMS.has(f.type)) return out
  const fr = footprint(f), [y0, y1] = verticalRange(f)
  for (const o of plan.furniture) {
    if (o.id === f.id || FLOOR_ITEMS.has(o.type) || pairAllowed(f, o)) continue
    const [o0, o1] = verticalRange(o)
    if (y1 <= o0 + EPS || o1 <= y0 + EPS) continue // 높이가 안 겹친다(탁자 위 조명, 조리대 위 상부장)
    if (rectsOverlap(fr, footprint(o))) out.furniture.push(o.id)
  }
  for (const w of plan.walls) if (y0 < w.height && rectsOverlap(fr, wallRect(w))) out.walls.push(w.id)
  return out
}
export const isFree = (plan: Plan, f: Furniture) => { const b = blockers(plan, f); return !b.furniture.length && !b.walls.length }

const normDeg = (d: number) => ((Math.round(d) % 360) + 360) % 360

// 벽에 붙이기: 벽에 붙여 쓰는 가구가 벽 가까이(SNAP_DIST) 오면 뒷면을 벽에 붙이고 방향을 맞춘다.
// 그 뒤 옆면이 모서리의 다른 벽에 가까우면 그 벽에도 붙인다. 붙일 벽이 없으면 그대로 돌려준다
export function snapToWall(plan: Plan, f: Furniture, dist = SNAP_DIST): Furniture {
  if (!WALL_ITEMS.has(f.type)) return f
  let best: { w: Wall; s: number; t: number; len: number; ux: number; uy: number; nx: number; ny: number } | null = null
  for (const w of plan.walls) {
    const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y)
    if (len < f.w * 0.6) continue // 가구보다 훨씬 짧은 벽에는 붙이지 않는다
    const ux = (w.b.x - w.a.x) / len, uy = (w.b.y - w.a.y) / len, nx = -uy, ny = ux
    const t = (f.x - w.a.x) * ux + (f.y - w.a.y) * uy, s = (f.x - w.a.x) * nx + (f.y - w.a.y) * ny
    if (t < 0 || t > len) continue
    if (Math.abs(s) > w.thickness / 2 + f.d / 2 + dist) continue
    if (!best || Math.abs(s) < Math.abs(best.s)) best = { w, s, t, len, ux, uy, nx, ny }
  }
  if (!best) return f
  const side = best.s >= 0 ? 1 : -1
  const nx = best.nx * side, ny = best.ny * side // 벽에서 가구 쪽으로
  const inset = 5 // 모서리에서 만나는 벽 두께의 절반
  const lo = f.w / 2 + inset, hi = best.len - f.w / 2 - inset
  const t = lo <= hi ? Math.min(hi, Math.max(lo, best.t)) : best.len / 2
  const off = best.w.thickness / 2 + f.d / 2
  let x = best.w.a.x + best.ux * t + nx * off, y = best.w.a.y + best.uy * t + ny * off
  // 옆면을 모서리 벽에 붙이기
  for (const w of plan.walls) {
    if (w === best.w) continue
    const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y)
    const ux = (w.b.x - w.a.x) / len, uy = (w.b.y - w.a.y) / len, n2x = -uy, n2y = ux
    if (Math.abs(best.ux * n2x + best.uy * n2y) < 0.9) continue // 거의 직각인 벽만
    const t2 = (x - w.a.x) * ux + (y - w.a.y) * uy
    if (t2 < -w.thickness || t2 > len + w.thickness) continue
    const s2 = (x - w.a.x) * n2x + (y - w.a.y) * n2y
    const gap = Math.abs(s2) - w.thickness / 2 - f.w / 2
    if (gap > -dist && gap < dist) { const k = s2 >= 0 ? -gap : gap; x += n2x * k; y += n2y * k }
  }
  return { ...f, x: Math.round(x), y: Math.round(y), rot: normDeg((Math.atan2(-nx, ny) * 180) / Math.PI) }
}

// 새 가구를 넣을 빈 자리: (x, y)에서 가까운 순서로 찾는다. 집 안이고 아무것과도 안 겹치는 곳
export function findFreeSpot(plan: Plan, f: Furniture, step = 20, maxR = 800): { x: number; y: number } | null {
  const ok = (x: number, y: number) => !isOutside(plan, { x, y }) && isFree(plan, { ...f, x, y })
  if (ok(f.x, f.y)) return { x: f.x, y: f.y }
  for (let r = step; r <= maxR; r += step) {
    for (let i = -r; i <= r; i += step) {
      for (const [x, y] of [[f.x + i, f.y - r], [f.x + i, f.y + r], [f.x - r, f.y + i], [f.x + r, f.y + i]]) if (ok(x, y)) return { x, y }
    }
  }
  return null
}

// 걷기에서 몸으로 막히는 가구: 바닥 깔개·계단(밟고 오르는 것)·머리 위에 뜬 것(조명, 상부장)은 뺀다
const WALKABLE = new Set(['stairs', 'stairsdown'])
export type WalkSolid = { id: string; cx: number; cz: number; hw: number; hd: number; c: number; s: number }
export function walkSolids(plan: Plan): WalkSolid[] {
  const out: WalkSolid[] = []
  for (const f of plan.furniture) {
    if (FLOOR_ITEMS.has(f.type) || WALKABLE.has(f.type)) continue
    if ((f as Furniture & { visible?: boolean }).visible === false) continue
    if (verticalRange(f)[0] >= 150) continue
    const r = rad(f.rot)
    out.push({ id: f.id, cx: f.x, cz: f.y, hw: f.w / 2, hd: f.d / 2, c: Math.cos(r), s: Math.sin(r) })
  }
  return out
}
// (x, z)가 어느 가구 안(여유 margin 포함)에 있는지: 그 가구 id들
export function insideSolids(solids: WalkSolid[], x: number, z: number, margin: number): string[] {
  const hit: string[] = []
  for (const w of solids) {
    const dx = x - w.cx, dz = z - w.cz
    const lx = w.c * dx + w.s * dz, lz = -w.s * dx + w.c * dz
    if (Math.abs(lx) < w.hw + margin && Math.abs(lz) < w.hd + margin) hit.push(w.id)
  }
  return hit
}
// 걸음을 막을지: 새 자리가 가구 안인데, 지금 이미 그 가구 안에 있던 것이 아니면 막는다(안에 끼어 있으면 빠져나올 수 있게)
export function furnitureBlocks(solids: WalkSolid[], fromX: number, fromZ: number, toX: number, toZ: number, margin = 15): boolean {
  const to = insideSolids(solids, toX, toZ, margin)
  if (!to.length) return false
  const from = insideSolids(solids, fromX, fromZ, margin)
  return to.some((id) => !from.includes(id))
}
