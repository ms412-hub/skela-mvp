// 하우징 게임에서 배운 것 (시험판): 방 도구, 시간대 조명, 손님 부탁 미션. 화면 없이 계산만 한다
import * as P from '../Plan.ts'
import type { Plan, Vec } from '../Plan.ts'
import { findRooms } from './cad.ts'

/* ───── 방 도구: 네모 하나로 벽 네 개 ───── */
// 두 모서리로 만든 네모의 네 변. 이미 같은 줄에 있는 벽과 겹치는 부분은 빼고(벽을 같이 쓴다) 남은 부분만 새 벽으로
export function roomEdges(a: Vec, b: Vec): [Vec, Vec][] {
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y)
  return [
    [{ x: x0, y: y0 }, { x: x1, y: y0 }],
    [{ x: x1, y: y0 }, { x: x1, y: y1 }],
    [{ x: x1, y: y1 }, { x: x0, y: y1 }],
    [{ x: x0, y: y1 }, { x: x0, y: y0 }],
  ]
}
const TOL = 1
// 한 변(가로 또는 세로)에서 기존 벽이 덮는 구간을 빼고 남은 조각들
export function uncovered(plan: Plan, s: Vec, e: Vec): [Vec, Vec][] {
  const horiz = Math.abs(s.y - e.y) < TOL
  const fixed = horiz ? s.y : s.x
  const lo = horiz ? Math.min(s.x, e.x) : Math.min(s.y, e.y), hi = horiz ? Math.max(s.x, e.x) : Math.max(s.y, e.y)
  const cover: [number, number][] = []
  for (const w of plan.walls) {
    const wh = Math.abs(w.a.y - w.b.y) < TOL, wv = Math.abs(w.a.x - w.b.x) < TOL
    if (horiz && wh && Math.abs(w.a.y - fixed) < TOL) cover.push([Math.min(w.a.x, w.b.x), Math.max(w.a.x, w.b.x)])
    if (!horiz && wv && Math.abs(w.a.x - fixed) < TOL) cover.push([Math.min(w.a.y, w.b.y), Math.max(w.a.y, w.b.y)])
  }
  cover.sort((p, q) => p[0] - q[0])
  const out: [number, number][] = []
  let cur = lo
  for (const [c0, c1] of cover) {
    if (c1 <= cur || c0 >= hi) continue
    if (c0 > cur) out.push([cur, Math.min(c0, hi)])
    cur = Math.max(cur, c1)
    if (cur >= hi) break
  }
  if (cur < hi) out.push([cur, hi])
  return out.filter(([p, q]) => q - p >= P.MIN_WALL).map(([p, q]) => horiz ? [{ x: p, y: fixed }, { x: q, y: fixed }] : [{ x: fixed, y: p }, { x: fixed, y: q }])
}
export function addRoom(plan: Plan, a: Vec, b: Vec): { plan: Plan; added: number } {
  if (Math.abs(a.x - b.x) < P.MIN_WALL || Math.abs(a.y - b.y) < P.MIN_WALL) return { plan, added: 0 }
  let next = plan, added = 0
  for (const [s, e] of roomEdges(a, b)) for (const [p, q] of uncovered(plan, s, e)) { next = P.addWall(next, p, q); added++ }
  return { plan: next, added }
}
// "400 300", "400x300", "400*300" → 가로·세로(cm)
export function parseSize(s: string): { w: number; h: number } | null {
  const m = s.trim().match(/^(\d+(?:\.\d+)?)\s*[x×*, ]\s*(\d+(?:\.\d+)?)$/i)
  if (!m) return null
  const w = Number(m[1]), h = Number(m[2])
  return w >= P.MIN_WALL && h >= P.MIN_WALL ? { w, h } : null
}

/* ───── 시간대 조명 ───── */
export type TimeOfDay = 'morning' | 'day' | 'evening' | 'night'
export type Light = { label: string; sky: number; hemiSky: number; hemiGround: number; hemi: number; sunColor: number; sun: number; elev: number; az: number; lamps: boolean }
// elev: 해 높이(도), az: 해 방향(도, 0 = +x쪽에서 비춤). lamps: 집 안 조명을 켤지
export const TIMES: Record<TimeOfDay, Light> = {
  morning: { label: '아침', sky: 0xcfe0ee, hemiSky: 0xfff3e2, hemiGround: 0x8a8478, hemi: 1.35, sunColor: 0xffe2b8, sun: 1.5, elev: 22, az: 200, lamps: false },
  day: { label: '낮', sky: 0xbcd3e6, hemiSky: 0xffffff, hemiGround: 0x8a8478, hemi: 1.6, sunColor: 0xffffff, sun: 1.7, elev: 58, az: 240, lamps: false },
  evening: { label: '저녁', sky: 0xe7b08a, hemiSky: 0xffd2a8, hemiGround: 0x6e5a4c, hemi: 0.95, sunColor: 0xff9a52, sun: 1.25, elev: 9, az: 320, lamps: true },
  night: { label: '밤', sky: 0x1b2433, hemiSky: 0x7085b0, hemiGround: 0x202024, hemi: 0.42, sunColor: 0x9fb4e8, sun: 0.28, elev: 40, az: 120, lamps: true },
}
export const TIME_ORDER: TimeOfDay[] = ['morning', 'day', 'evening', 'night']
export function sunOffset(t: TimeOfDay, size: number): { x: number; y: number; z: number } {
  const L = TIMES[t], e = (L.elev * Math.PI) / 180, a = (L.az * Math.PI) / 180, r = size * 1.4
  return { x: Math.cos(a) * Math.cos(e) * r, y: Math.sin(e) * r, z: Math.sin(a) * Math.cos(e) * r }
}

/* ───── 손님 부탁 미션 ───── */
export type MissionFlags = { walked: boolean; shot: boolean }
export type Step = { id: string; title: string; hint: string; done: boolean }
export const CLIENT = { name: '대학생 민지', ask: '혼자 살 작은 집이 필요해요. 잠잘 방이랑, 밥 먹고 쉴 거실이 따로 있으면 좋겠어요!' }
// 지금 층 기준 (빈 땅에서 시작하면 그 층만 비우므로)
export function missionSteps(plan: Plan, flags: MissionFlags): Step[] {
  const plans = [plan]
  const rooms = plans.flatMap((p) => findRooms(p))
  const count = (pred: (p: Plan) => number) => plans.reduce((s, p) => s + pred(p), 0)
  const doors = count((p) => p.openings.filter((o) => o.kind === 'door').length)
  const windows = count((p) => p.openings.filter((o) => o.kind === 'window').length)
  const has = (n: string) => rooms.some((r) => r.name.startsWith(n))
  const living = rooms.some((r) => r.name.includes('거실') || r.name.includes('주방'))
  return [
    { id: 'room', title: '방 만들기', hint: '방 도구(M)로 바닥을 두 번 눌러 네모 방을 만들어요', done: rooms.length >= 1 },
    { id: 'two', title: '방 두 개로 나누기', hint: '방 도구로 옆에 붙여 하나 더. 붙은 벽은 같이 써요', done: rooms.length >= 2 },
    { id: 'door', title: '문 달기', hint: '문 넣기(O)로 방 사이 벽을 눌러요', done: doors >= 1 },
    { id: 'window', title: '창문 내기', hint: '창문 넣기(N)로 바깥 벽을 눌러요', done: windows >= 1 },
    { id: 'bed', title: '침실 꾸미기', hint: '한 방에 침대를 놓으면 침실이 돼요', done: has('침실') },
    { id: 'living', title: '거실 꾸미기', hint: '다른 방에 소파나 식탁을 놓아요', done: living },
    { id: 'walk', title: '걸어서 들어가 보기', hint: '위의 걷기를 눌러 집 안을 걸어요', done: flags.walked },
    { id: 'shot', title: '그림으로 보여 주기', hint: '위의 내보내기에서 이미지나 도면을 저장해요', done: flags.shot },
  ]
}
