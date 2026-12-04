// 도면 계산 (화면 없음, 단위 cm): 전개도용 방 찾기와 펼친 배치, 사방 입면도·조감도 카메라, 단면 자르는 판.
// 좌표: 평면도 x·y + 높이 h. three.js로는 (X=x, Y=h, Z=y). 평면도 아래쪽(+y)을 건물 정면으로 본다.
import type { Plan, Vec, Wall } from '../Plan.ts'
import { isOutside } from './house.ts'

export type Rect = { x0: number; y0: number; x1: number; y1: number }
export type V3 = [number, number, number]
export type WallSide = 'top' | 'right' | 'bottom' | 'left'
// 전개도는 시계 방향으로 A(위쪽 벽) → B(오른쪽) → C(아래쪽) → D(왼쪽)
export const WALL_SIDES: WallSide[] = ['top', 'right', 'bottom', 'left']
export const WALL_LETTER: Record<WallSide, string> = { top: 'A', right: 'B', bottom: 'C', left: 'D' }
export const WALL_NAME: Record<WallSide, string> = { top: '위쪽 벽', right: '오른쪽 벽', bottom: '아래쪽 벽', left: '왼쪽 벽' }

/* ───── 전개도: 방 찾기 ───── */
export type RoomRect = Rect & { height: number; walls: Record<WallSide, string>; thick: Record<WallSide, number> }

// p에서 (dx, dy) 방향으로 가장 가까이 닿는 벽 (벽 가운데 선 기준 거리)
function nearestHit(plan: Plan, p: Vec, dx: number, dy: number): { t: number; wall: Wall } | null {
  let best: { t: number; wall: Wall } | null = null
  for (const w of plan.walls) {
    const ex = w.b.x - w.a.x, ey = w.b.y - w.a.y
    const den = dx * ey - dy * ex
    if (Math.abs(den) < 1e-9) continue
    const qx = w.a.x - p.x, qy = w.a.y - p.y
    const t = (qx * ey - qy * ex) / den
    const u = (qx * dy - qy * dx) / den
    if (t > 1e-6 && u >= -1e-6 && u <= 1 + 1e-6 && (!best || t < best.t)) best = { t, wall: w }
  }
  return best
}

// 클릭한 점이 들어 있는 방: 네 방향으로 가장 가까운 벽의 안쪽 면으로 둘러싼 네모. 집 밖이거나 너무 좁으면 null
// (네모가 아닌 방은 클릭한 점에서 보이는 네 벽으로 만든 네모로 본다)
export function roomRectAt(plan: Plan, p: Vec): RoomRect | null {
  if (isOutside(plan, p)) return null
  const up = nearestHit(plan, p, 0, -1), right = nearestHit(plan, p, 1, 0), down = nearestHit(plan, p, 0, 1), left = nearestHit(plan, p, -1, 0)
  if (!up || !right || !down || !left) return null
  const r = {
    x0: p.x - left.t + left.wall.thickness / 2,
    x1: p.x + right.t - right.wall.thickness / 2,
    y0: p.y - up.t + up.wall.thickness / 2,
    y1: p.y + down.t - down.wall.thickness / 2,
  }
  if (r.x1 - r.x0 < 40 || r.y1 - r.y0 < 40) return null
  if (p.x < r.x0 || p.x > r.x1 || p.y < r.y0 || p.y > r.y1) return null // 벽 두께 안을 눌렀다
  const hit = { top: up, right, bottom: down, left }
  return {
    ...r,
    height: Math.max(...WALL_SIDES.map((s) => hit[s].wall.height)),
    walls: { top: up.wall.id, right: right.wall.id, bottom: down.wall.id, left: left.wall.id },
    thick: { top: up.wall.thickness, right: right.wall.thickness, bottom: down.wall.thickness, left: left.wall.thickness },
  }
}

// 방 안에서 한 벽을 똑바로 보는 직교 카메라. 카메라는 맞은편 벽 안쪽 면에 서서 그 벽을 본다.
// width: 화면 가로(cm), height: 벽 높이. far는 그 벽 두께까지만 (벽 너머 방은 찍히지 않게)
export type OrthoView = { pos: V3; target: V3; up: V3; width: number; height: number; near: number; far: number }
export function wallElevationView(room: RoomRect, side: WallSide): OrthoView {
  const cx = (room.x0 + room.x1) / 2, cz = (room.y0 + room.y1) / 2, h = room.height / 2
  const w = room.x1 - room.x0, d = room.y1 - room.y0
  const look: Record<WallSide, { pos: V3; dir: V3; width: number; depth: number }> = {
    top: { pos: [cx, h, room.y1], dir: [0, 0, -1], width: w, depth: d },
    bottom: { pos: [cx, h, room.y0], dir: [0, 0, 1], width: w, depth: d },
    right: { pos: [room.x0, h, cz], dir: [1, 0, 0], width: d, depth: w },
    left: { pos: [room.x1, h, cz], dir: [-1, 0, 0], width: d, depth: w },
  }
  const v = look[side]
  return { pos: v.pos, target: [v.pos[0] + v.dir[0], v.pos[1] + v.dir[1], v.pos[2] + v.dir[2]], up: [0, 1, 0], width: v.width, height: room.height, near: 0.5, far: v.depth + room.thick[side] + 1 }
}
// 방 바닥을 바로 위에서 보는 직교 카메라 (화면 위 = 평면도 위쪽)
export function roomFloorView(room: RoomRect): OrthoView {
  const cx = (room.x0 + room.x1) / 2, cz = (room.y0 + room.y1) / 2
  return { pos: [cx, room.height + 50, cz], target: [cx, 0, cz], up: [0, 0, -1], width: room.x1 - room.x0, height: room.y1 - room.y0, near: 1, far: room.height + 200 }
}

// 펼친 전개도 배치: 바닥을 가운데 두고 네 벽을 바닥 가장자리에서 바깥으로 눕힌다(십자 모양).
// rot: 벽 그림(방 안에서 본 모습, 아래가 바닥 선)을 시계 방향으로 돌리는 각도. 단위는 cm 그대로
export type Placed = { x: number; y: number; w: number; h: number; rot: 0 | 90 | 180 | 270 }
export function unfoldLayout(w: number, d: number, H: number): { width: number; height: number; floor: Placed } & Record<WallSide, Placed> {
  return {
    width: w + 2 * H,
    height: d + 2 * H,
    floor: { x: H, y: H, w, h: d, rot: 0 },
    top: { x: H, y: 0, w, h: H, rot: 0 },
    bottom: { x: H, y: H + d, w, h: H, rot: 180 },
    right: { x: H + w, y: H, w: H, h: d, rot: 90 },
    left: { x: 0, y: H, w: H, h: d, rot: 270 },
  }
}
// 펼친 정도(0 = 상자처럼 세움, 1 = 바닥에 눕힘) → 벽이 바닥 가장자리를 축으로 선 각도(라디안, 0 = 눕힘)
export const foldAngle = (open: number) => (Math.PI / 2) * (1 - Math.min(1, Math.max(0, open)))

/* ───── 사방 입면도 · 조감도 ───── */
export type Side = 'front' | 'right' | 'back' | 'left'
export const SIDES: Side[] = ['front', 'right', 'back', 'left']
export const SIDE_LABEL: Record<Side, string> = { front: '정면도', right: '우측면도', back: '배면도', left: '좌측면도' }

// 건물 밖에서 한 면을 똑바로 보는 직교 카메라. b: 평면 범위, top: 지붕까지 높이. 여백은 큰 쪽 길이의 margin 비율
export function elevationView(side: Side, b: Rect, top: number, margin = 0.06): OrthoView {
  const cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2
  const dx = b.x1 - b.x0, dz = b.y1 - b.y0
  const far = Math.max(dx, dz) * 2 + 2000
  const v: Record<Side, { pos: V3; dir: V3; width: number }> = {
    front: { pos: [cx, top / 2, b.y1 + far / 2], dir: [0, 0, -1], width: dx },
    back: { pos: [cx, top / 2, b.y0 - far / 2], dir: [0, 0, 1], width: dx },
    right: { pos: [b.x1 + far / 2, top / 2, cz], dir: [-1, 0, 0], width: dz },
    left: { pos: [b.x0 - far / 2, top / 2, cz], dir: [1, 0, 0], width: dz },
  }
  const s = v[side], m = Math.max(s.width, top) * margin
  return { pos: s.pos, target: [s.pos[0] + s.dir[0], s.pos[1], s.pos[2] + s.dir[2]], up: [0, 1, 0], width: s.width + 2 * m, height: top + 2 * m, near: 1, far: far + 10 }
}

// 조감도: 건물 앞 왼쪽 위에서 내려다보는 원근 카메라. 건물 전체(지붕 포함)를 감싸는 공이 화면에 들어오게
export function aerialView(b: Rect, top: number, aspect: number, fovDeg = 35): { pos: V3; target: V3 } {
  const cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2
  const r = 0.5 * Math.hypot(b.x1 - b.x0, b.y1 - b.y0, top)
  const vf = (fovDeg * Math.PI) / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * aspect)
  const dist = (r / Math.sin(Math.min(vf, hf) / 2)) * 1.05
  const dir = [-0.62, 0.62, 0.9], L = Math.hypot(...dir)
  const target: V3 = [cx, top * 0.4, cz]
  return { pos: [target[0] + (dir[0] / L) * dist, target[1] + (dir[1] / L) * dist, target[2] + (dir[2] / L) * dist], target }
}

/* ───── 단면 자르기 ───── */
// h: 가로로 잘라 위를 걷어냄(층 평면처럼) · z: 앞뒤 방향으로 잘라 앞쪽을 걷어냄 · x: 좌우 방향으로 잘라 오른쪽을 걷어냄
export type SectionMode = 'off' | 'h' | 'z' | 'x'
export type Section = { mode: SectionMode; t: number; flip: boolean }
export const SECTION_LABEL: Record<Exclude<SectionMode, 'off'>, string> = { h: '가로', z: '세로 (앞뒤)', x: '세로 (좌우)' }
// three.js 자르기 판: normal·p + constant ≥ 0인 쪽이 남는다. at: 자른 위치(cm). quad: 자른 면 테두리(three 좌표, 여백 포함)
export function sectionPlane(s: Section, b: Rect, top: number, pad = 40): { normal: V3; constant: number; at: number; quad: V3[] } | null {
  if (s.mode === 'off') return null
  const t = Math.min(1, Math.max(0, s.t)), k = s.flip ? -1 : 1
  const x0 = b.x0 - pad, x1 = b.x1 + pad, z0 = b.y0 - pad, z1 = b.y1 + pad, y0 = -pad / 2, y1 = top + pad
  if (s.mode === 'h') {
    const at = t * top
    return { normal: [0, -k, 0], constant: k * at, at, quad: [[x0, at, z0], [x1, at, z0], [x1, at, z1], [x0, at, z1]] }
  }
  if (s.mode === 'z') {
    const at = b.y0 + t * (b.y1 - b.y0)
    return { normal: [0, 0, -k], constant: k * at, at, quad: [[x0, y0, at], [x1, y0, at], [x1, y1, at], [x0, y1, at]] }
  }
  const at = b.x0 + t * (b.x1 - b.x0)
  return { normal: [-k, 0, 0], constant: k * at, at, quad: [[at, y0, z0], [at, y0, z1], [at, y1, z1], [at, y1, z0]] }
}
export const keeps = (pl: { normal: V3; constant: number }, p: V3) => pl.normal[0] * p[0] + pl.normal[1] * p[1] + pl.normal[2] * p[2] + pl.constant >= 0

/* ───── 밑그림 ───── */
// 밑그림 사진을 평면도에 까는 자리. 가로 길이(cm)를 정하면 세로는 사진 비율대로
export type Underlay = { x: number; y: number; w: number; aspect: number; opacity: number; show: boolean }
export function underlayRect(u: Underlay): Rect {
  const h = u.w / (u.aspect || 1)
  return { x0: u.x - u.w / 2, y0: u.y - h / 2, x1: u.x + u.w / 2, y1: u.y + h / 2 }
}
// 두 점 사이 실제 길이를 알려 주면 밑그림 크기를 맞춘다: 사진 위 두 점(cm, 지금 크기 기준) 거리가 real cm가 되게. 가운데 기준으로 키운다
export function calibrateUnderlay(u: Underlay, a: Vec, b: Vec, real: number): Underlay {
  const cur = Math.hypot(b.x - a.x, b.y - a.y)
  if (cur < 1 || !(real > 0)) return u
  const k = real / cur
  return { ...u, w: u.w * k, x: a.x + (u.x - a.x) * k, y: a.y + (u.y - a.y) * k }
}
