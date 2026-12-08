// 집 짓기 명령어: 짧은 한국어 줄로 방·문·창·가구를 놓는다. 사람도, AI도 같은 말로 쓴다.
// 생각 (다른 도구에서 배운 것, 코드는 우리가 새로 씀):
//  - 좌표 대신 이름과 관계로 가리킨다 ("침실 위벽", "침대 옆")
//  - 한 줄마다 검사한다. 겹치거나 집 밖이면 그 줄만 취소하고, 왜 안 되는지와 대신 할 수 있는 것을 짧게 돌려준다
//  - 결과는 장면 전체가 아니라 "무엇이 어디로"만 짧게
// 화면 없이 계산만 한다 (단위 테스트 가능). 방 이름은 실행할 때마다 받는 rooms 지도에 남긴다
import * as P from '../Plan.ts'
import type { Furniture, Plan } from '../Plan.ts'
import { CATALOG_V2, furnitureTypeV2, matchType, type FurnitureTypeV2 } from './catalog2.ts'
import { WALL_ITEMS, alignToNeighbors, isFree as looseFree, snapToWall, FLOOR_ITEMS, footprint, rectsOverlap, verticalRange } from './placement.ts'
import { addRoom } from './housing.ts'
import { flipLooksSame } from './scene2.ts'

export type Rect = { x0: number; y0: number; x1: number; y1: number }
export type Rooms = Map<string, Rect>
export type Side = 'n' | 's' | 'e' | 'w'
export type LineResult = { line: number; text: string; ok: boolean; msg: string }
export type RunResult = { plan: Plan; rooms: Rooms; results: LineResult[]; summary: string }

const SIDE: Record<string, Side> = { 위: 'n', 북: 'n', 북쪽: 'n', 위쪽: 'n', 아래: 's', 남: 's', 남쪽: 's', 아래쪽: 's', 오른쪽: 'e', 동: 'e', 동쪽: 'e', 왼쪽: 'w', 서: 'w', 서쪽: 'w' }
const SIDE_NAME: Record<Side, string> = { n: '위', s: '아래', e: '오른쪽', w: '왼쪽' }
const GAP = 0 // 붙은 방은 벽을 같이 쓴다
const T = P.WALL_THICKNESS / 2
// 명령어로 놓을 때는 의자를 탁자 속에 넣는 것도 겹침으로 본다 (놓을 자리는 우리가 고르니까)
function isFree(plan: Plan, f: Furniture): boolean {
  if (!looseFree(plan, f)) return false
  if (FLOOR_ITEMS.has(f.type)) return true
  const [a0, a1] = verticalRange(f)
  return !plan.furniture.some((o) => { if (o.id === f.id || FLOOR_ITEMS.has(o.type)) return false; const [b0, b1] = verticalRange(o); return a0 < b1 - 1 && b0 < a1 - 1 && rectsOverlap(footprint(f), footprint(o)) })
}

// 명령어 설명 (AI에게 줄 짧은 설명서. 사람도 같은 것을 본다)
export const SCRIPT_SPEC = `집 짓기 명령어 (한 줄에 하나, # 뒤는 메모, 단위 cm, 위=북·아래=남·왼쪽=서·오른쪽=동)
방 <이름> <가로>x<세로> [<기준 방> <위|아래|왼쪽|오른쪽>]   예) 방 침실 350x300 거실 오른쪽
문 <방>-<방>  또는  문 <방> <위|아래|왼쪽|오른쪽>            예) 문 거실-침실, 문 거실 아래
창 <방> <위|아래|왼쪽|오른쪽> [개수]                        예) 창 침실 위 2
가구 <가구 이름> <방> [<위|아래|왼쪽|오른쪽>벽 | 가운데 | <가구> 옆 | <가구> 앞] [| 맞추기 | 반전 | 돌리기 <각도>]
                                                           예) 가구 침대 침실 위벽 / 가구 스툴 침대 옆 | 맞추기
지우기 <가구 이름>                                          예) 지우기 스툴`

const clean = (s: string) => s.replace(/#.*$/, '').trim()
const fmtRect = (r: Rect) => `${Math.round(r.x1 - r.x0)}×${Math.round(r.y1 - r.y0)}`
const sideOf = (w: string): Side | null => SIDE[w.replace(/벽$/, '')] ?? null

// 가구 이름 찾기: 이름이 똑같은 것 → id → 이름에 들어간 것(짧은 이름 먼저) → 찾기 말
export function findType(q: string): FurnitureTypeV2 | null {
  const s = q.trim().toLowerCase()
  return CATALOG_V2.find((t) => t.name.toLowerCase() === s) ?? furnitureTypeV2(q) ?? CATALOG_V2.filter((t) => t.name.toLowerCase().includes(s)).sort((a, b) => a.name.length - b.name.length)[0] ?? CATALOG_V2.find((t) => matchType(t, s)) ?? null
}
// 비슷한 가구 이름 몇 개 (틀린 이름일 때 알려 주기)
export function similarTypes(q: string, n = 3): string[] {
  const s = q.trim()
  const score = (name: string) => { let c = 0; for (const ch of new Set(s)) if (name.includes(ch)) c++; return c / Math.max(s.length, 1) }
  return CATALOG_V2.map((t) => ({ name: t.name, sc: score(t.name) })).filter((x) => x.sc >= 0.5).sort((a, b) => b.sc - a.sc).slice(0, n).map((x) => x.name)
}

// 방 하나의 변 위 가운데 점과, 그 변이 이어지는 방향 (벽 찾기용)
function sideSeg(r: Rect, s: Side): [P.Vec, P.Vec] {
  return s === 'n' ? [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }] : s === 's' ? [{ x: r.x0, y: r.y1 }, { x: r.x1, y: r.y1 }] : s === 'w' ? [{ x: r.x0, y: r.y0 }, { x: r.x0, y: r.y1 }] : [{ x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }]
}
// 점 p를 지나는 벽과 그 벽 위의 위치 t (0~1)
function wallAt(plan: Plan, p: P.Vec): { id: string; t: number } | null {
  for (const w of plan.walls) {
    const n = P.nearestOnSegment(p, w.a, w.b)
    if (n.dist < 1) return { id: w.id, t: n.t }
  }
  return null
}
// 두 방이 맞닿은 변 (겹치는 구간). 없으면 null
function sharedEdge(a: Rect, b: Rect): [P.Vec, P.Vec] | null {
  const ov = (p0: number, p1: number, q0: number, q1: number) => [Math.max(p0, q0), Math.min(p1, q1)]
  const near = (u: number, v: number) => Math.abs(u - v) < 1
  if (near(a.x1, b.x0) || near(a.x0, b.x1)) { const x = near(a.x1, b.x0) ? a.x1 : a.x0; const [y0, y1] = ov(a.y0, a.y1, b.y0, b.y1); return y1 - y0 >= 100 ? [{ x, y: y0 }, { x, y: y1 }] : null }
  if (near(a.y1, b.y0) || near(a.y0, b.y1)) { const y = near(a.y1, b.y0) ? a.y1 : a.y0; const [x0, x1] = ov(a.x0, a.x1, b.x0, b.x1); return x1 - x0 >= 100 ? [{ x: x0, y }, { x: x1, y }] : null }
  return null
}
const inside = (r: Rect, f: Furniture) => {
  const c = Math.abs(Math.cos((f.rot * Math.PI) / 180)), s = Math.abs(Math.sin((f.rot * Math.PI) / 180))
  const hx = (f.w * c + f.d * s) / 2, hy = (f.w * s + f.d * c) / 2
  return f.x - hx >= r.x0 + T - 1 && f.x + hx <= r.x1 - T + 1 && f.y - hy >= r.y0 + T - 1 && f.y + hy <= r.y1 - T + 1
}
// 가구 앞이 방 안쪽을 보게 하는 각도 (뒤가 그 벽). 앞은 +z, rot 0이면 앞이 아래(남)
const ROT_FACING_IN: Record<Side, number> = { n: 0, s: 180, w: 270, e: 90 }

// 방 안에서 빈 자리 찾기: 처음 자리에서 가까운 순서로 (방 밖으로 나가지 않게)
function freeInRoom(plan: Plan, r: Rect, f: Furniture, step = 10): Furniture | null {
  const ok = (g: Furniture) => inside(r, g) && isFree(plan, g)
  if (ok(f)) return f
  for (let k = step; k <= Math.max(r.x1 - r.x0, r.y1 - r.y0); k += step) {
    for (let i = -k; i <= k; i += step) for (const [dx, dy] of [[i, -k], [i, k], [-k, i], [k, i]]) { const g = { ...f, x: f.x + dx, y: f.y + dy }; if (ok(g)) return g }
  }
  return null
}

// 이름(종류 이름 일부)으로 이미 놓인 가구 하나: 가장 나중에 놓은 것
function findPlaced(plan: Plan, q: string): Furniture | null {
  const t = findType(q)
  const list = plan.furniture.filter((f) => (t && f.type === t.id) || (furnitureTypeV2(f.type)?.name ?? '').includes(q))
  return list[list.length - 1] ?? null
}
const tname = (f: Furniture) => furnitureTypeV2(f.type)?.name ?? f.type

// 줄 하나 실행. 실패하면 plan을 그대로 두고 ok: false
function runLine(plan: Plan, rooms: Rooms, raw: string, last: { room: string | null }): { plan: Plan; ok: boolean; msg: string } {
  const [main, ...mods] = raw.split('|').map((s) => s.trim())
  const w = main.split(/\s+/)
  const cmd = w[0]
  const roomOf = (name: string) => rooms.get(name)
  const noRoom = (name: string) => `'${name}' 방이 없어요. 있는 방: ${[...rooms.keys()].join(', ') || '없음 (먼저 "방 거실 400x300")'}`

  if (cmd === '방') {
    const name = w[1], size = w[2]?.match(/^(\d+)\s*[x×*]\s*(\d+)$/i)
    if (!name || !size) return { plan, ok: false, msg: '모양: 방 <이름> <가로>x<세로> [<기준 방> <방향>]' }
    if (rooms.has(name)) return { plan, ok: false, msg: `'${name}' 방이 이미 있어요. 다른 이름을 쓰세요.` }
    const W = Number(size[1]), D = Number(size[2])
    if (W < 100 || D < 100 || W > 3000 || D > 3000) return { plan, ok: false, msg: '방 크기는 100~3000cm로 해 주세요.' }
    let x0 = 0, y0 = 0
    const refName = w[3] ?? last.room, dir = w[4] ? sideOf(w[4]) : 'e'
    if (w[3] && !dir) return { plan, ok: false, msg: `방향은 위·아래·왼쪽·오른쪽 중 하나예요 ('${w[4] ?? ''}')` }
    const ref = refName ? roomOf(refName) : null
    if (w[3] && !ref) return { plan, ok: false, msg: noRoom(w[3]) }
    if (ref && dir) {
      // 기준 방 옆에 붙인다: 옆이면 위쪽 끝을, 위아래면 왼쪽 끝을 맞춘다
      if (dir === 'e') { x0 = ref.x1 + GAP; y0 = ref.y0 } else if (dir === 'w') { x0 = ref.x0 - W - GAP; y0 = ref.y0 } else if (dir === 's') { x0 = ref.x0; y0 = ref.y1 + GAP } else { x0 = ref.x0; y0 = ref.y0 - D - GAP }
    } else if (plan.walls.length) {
      // 이미 벽이 있는 땅(템플릿 등): 그 집 오른쪽 끝에 붙여 짓는다
      const xs = plan.walls.flatMap((q) => [q.a.x, q.b.x]), ys = plan.walls.flatMap((q) => [q.a.y, q.b.y])
      x0 = Math.round(Math.max(...xs)); y0 = Math.round(Math.min(...ys))
    }
    const r = { x0, y0, x1: x0 + W, y1: y0 + D }
    for (const [n, o] of rooms) if (r.x0 < o.x1 - 1 && o.x0 < r.x1 - 1 && r.y0 < o.y1 - 1 && o.y0 < r.y1 - 1) return { plan, ok: false, msg: `'${n}' 방과 겹쳐요. 다른 방향으로 붙여 보세요.` }
    // 방 안을 가로지르는 기존 벽이 있으면 안 된다 (테두리에 겹치는 벽은 괜찮다)
    const m = T + 1, cut = plan.walls.find((q) => { const lo = (a: number, b: number) => Math.min(a, b), hi = (a: number, b: number) => Math.max(a, b); return lo(q.a.x, q.b.x) < r.x1 - m && hi(q.a.x, q.b.x) > r.x0 + m && lo(q.a.y, q.b.y) < r.y1 - m && hi(q.a.y, q.b.y) > r.y0 + m })
    if (cut) return { plan, ok: false, msg: '그 자리에 이미 다른 벽이 지나가요. 기준 방과 방향을 바꿔 보세요.' }
    const res = addRoom(plan, { x: r.x0, y: r.y0 }, { x: r.x1, y: r.y1 })
    rooms.set(name, r); last.room = name
    return { plan: res.plan, ok: true, msg: `${name} ${fmtRect(r)}${ref && dir ? ` · ${refName} ${SIDE_NAME[dir]}` : ''} · 새 벽 ${res.added}개` }
  }

  if (cmd === '문' || cmd === '창') {
    const kind = cmd === '문' ? 'door' : 'window'
    let seg: [P.Vec, P.Vec] | null = null, where = ''
    const pair = w[1]?.split('-')
    if (kind === 'door' && pair?.length === 2) {
      const a = roomOf(pair[0]), b = roomOf(pair[1])
      if (!a || !b) return { plan, ok: false, msg: noRoom(!a ? pair[0] : pair[1]) }
      seg = sharedEdge(a, b)
      if (!seg) return { plan, ok: false, msg: `${pair[0]}와 ${pair[1]}이 1m 넘게 맞닿아 있지 않아요.` }
      where = `${pair[0]}-${pair[1]}`
    } else {
      const r = w[1] ? roomOf(w[1]) : null, s = w[2] ? sideOf(w[2]) : null
      if (!r) return { plan, ok: false, msg: w[1] ? noRoom(w[1]) : `모양: ${cmd} <방> <방향>` }
      if (!s) return { plan, ok: false, msg: '방향은 위·아래·왼쪽·오른쪽 중 하나예요.' }
      seg = sideSeg(r, s); where = `${w[1]} ${SIDE_NAME[s]}`
    }
    const n = kind === 'window' ? Math.max(1, Math.min(4, Number(w[3]) || 1)) : 1
    let next = plan, made = 0
    for (let i = 0; i < n; i++) {
      const base = (i + 1) / (n + 1), span = 0.5 / (n + 1)
      for (const dk of [0, 0.25, -0.25, 0.5, -0.5, 0.75, -0.75, 1, -1]) {
        const k = base + dk * span
        const p = { x: seg[0].x + (seg[1].x - seg[0].x) * k, y: seg[0].y + (seg[1].y - seg[0].y) * k }
        const wa = wallAt(next, p)
        if (!wa) continue
        const after = P.addOpening(next, wa.id, wa.t, kind)
        if (after !== next) { next = after; made++; break }
      }
    }
    if (!made) return { plan, ok: false, msg: `${where}에 ${cmd}을 낼 자리가 없어요 (벽이 짧거나 이미 다른 문·창이 있어요).` }
    return { plan: next, ok: true, msg: `${cmd} ${made}개 → ${where}${made < n ? ` (자리가 모자라 ${n - made}개는 못 냄)` : ''}` }
  }

  if (cmd === '가구') {
    // 가구 <이름...> <방> [자리...]: 방 이름이 나오는 자리로 가구 이름과 자리를 나눈다
    let ri = w.findIndex((x, i) => i > 1 && rooms.has(x))
    let room = ri >= 0 ? w[ri] : '', r = ri >= 0 ? rooms.get(room)! : null, q = '', at: string[] = []
    if (ri >= 0) { q = w.slice(1, ri).join(' '); at = w.slice(ri + 1) }
    else if (w.length >= 4 && (w[w.length - 1] === '옆' || w[w.length - 1] === '앞')) {
      // 가구 <이름> <기준 가구> 옆|앞: 방은 기준 가구가 있는 방
      const o = findPlaced(plan, w[w.length - 2])
      const hit = o ? [...rooms].find(([, rr]) => o.x > rr.x0 && o.x < rr.x1 && o.y > rr.y0 && o.y < rr.y1) : undefined
      if (!o) return { plan, ok: false, msg: `'${w[w.length - 2]}'이 아직 없어요. 먼저 놓아 주세요.` }
      if (!hit) return { plan, ok: false, msg: `${w[w.length - 2]}이 어느 방에도 없어요. 방 이름을 같이 써 주세요.` }
      ;[room, r] = hit; q = w.slice(1, w.length - 2).join(' '); at = w.slice(w.length - 2)
    } else {
      if (w.length < 3) return { plan, ok: false, msg: '모양: 가구 <가구 이름> <방> [자리]' }
      const lastW = w[w.length - 1], placeWord = lastW === '가운데' || !!sideOf(lastW)
      return { plan, ok: false, msg: noRoom(placeWord && w.length >= 4 ? w[w.length - 2] : lastW) }
    }
    if (!r || !q) return { plan, ok: false, msg: '모양: 가구 <가구 이름> <방> [자리]' }
    const t = findType(q)
    if (!t) { const sim = similarTypes(q); return { plan, ok: false, msg: `'${q}' 가구가 없어요.${sim.length ? ` 비슷한 것: ${sim.join(', ')}` : ''}` } }
    let f: Furniture = { id: P.nextId('furn', plan.furniture.map((x) => x.id)), type: t.id, x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2, rot: 0, w: t.w, d: t.d, h: t.h, color: t.color }
    let how = '가운데'
    if (at[0] === '가운데' || at.length === 0) { /* 가운데 */ }
    else if (at.length === 1 && sideOf(at[0])) {
      const s = sideOf(at[0])!
      f.rot = ROT_FACING_IN[s]
      const deep = f.d // 돌린 뒤에도 깊이 방향은 벽과 수직
      if (s === 'n') f.y = r.y0 + T + deep / 2; else if (s === 's') f.y = r.y1 - T - deep / 2; else if (s === 'w') f.x = r.x0 + T + deep / 2; else f.x = r.x1 - T - deep / 2
      if (WALL_ITEMS.has(t.id)) f = snapToWall(plan, f)
      how = `${SIDE_NAME[s]}벽`
    } else if (at.length === 2 && (at[1] === '옆' || at[1] === '앞')) {
      const o = findPlaced(plan, at[0])
      if (!o) return { plan, ok: false, msg: `'${at[0]}'이 아직 없어요. 먼저 놓아 주세요.` }
      const rad = (o.rot * Math.PI) / 180, ux = Math.cos(rad), uy = Math.sin(rad), zx = -uy, zy = ux
      f.rot = o.rot
      if (at[1] === '옆') { const off = o.w / 2 + f.w / 2 + 2; f.x = o.x + ux * off; f.y = o.y + uy * off; const back = -o.d / 2 + f.d / 2; f.x += zx * back; f.y += zy * back }
      else { f.rot = (o.rot + 180) % 360; const off = o.d / 2 + f.d / 2 + 40; f.x = o.x + zx * off; f.y = o.y + zy * off }
      how = `${tname(o)} ${at[1]}`
    } else return { plan, ok: false, msg: `자리는 "위벽", "가운데", "<가구> 옆", "<가구> 앞" 중 하나예요 ('${at.join(' ')}')` }
    f.x = Math.round(f.x); f.y = Math.round(f.y)
    const placed = FLOOR_ITEMS.has(t.id) ? (inside(r, f) ? f : null) : freeInRoom(plan, r, f)
    if (!placed) return { plan, ok: false, msg: `${room}에 ${t.name}을 놓을 빈자리가 없어요. 방을 키우거나 다른 가구를 지워 보세요.` }
    f = placed
    let next: Plan = { ...plan, furniture: [...plan.furniture, f] }
    const notes: string[] = []
    for (const m of mods) {
      const mw = m.split(/\s+/)
      if (mw[0] === '맞추기') { const a = alignToNeighbors(next, f); if (a && inside(r, a.f)) { f = a.f; notes.push('맞춤') } else notes.push('맞출 것 없음') }
      else if (mw[0] === '반전') { f = { ...f, flip: !(f as Furniture & { flip?: boolean }).flip } as Furniture; notes.push(flipLooksSame(f.type) ? '반전 (양쪽 같은 모양이라 똑같아 보여요)' : '반전') }
      else if (mw[0] === '돌리기') {
        const deg = Number(mw[1] ?? 90); if (!Number.isFinite(deg)) return { plan, ok: false, msg: '돌리기 뒤에는 각도(숫자)를 써요. 예) | 돌리기 45' }
        const g = { ...f, rot: (((f.rot + deg) % 360) + 360) % 360 }
        if (inside(r, g) && isFree(next, g)) { f = g; notes.push(`${deg}° 돌림`) } else notes.push('돌리면 겹쳐서 안 돌림')
      } else return { plan, ok: false, msg: `'| ${mw[0]}'은 모르는 말이에요. 맞추기·반전·돌리기만 돼요.` }
      next = { ...plan, furniture: [...plan.furniture, f] }
    }
    return { plan: next, ok: true, msg: `${t.name} → ${room} ${how} (${f.x}, ${f.y}, ${f.rot}°)${notes.length ? ' · ' + notes.join(' · ') : ''}` }
  }

  if (cmd === '지우기') {
    const q = w.slice(1).join(' ')
    const o = q ? findPlaced(plan, q) : null
    if (!o) return { plan, ok: false, msg: `'${q}' 가구가 없어요.` }
    return { plan: P.removeFurniture(plan, o.id), ok: true, msg: `${tname(o)} 지움` }
  }
  return { plan, ok: false, msg: `'${cmd}'은 모르는 명령이에요. 방·문·창·가구·지우기 중 하나로 시작해요.` }
}

// 여러 줄 실행. 실패한 줄은 건너뛰고(그 줄만 취소) 다음 줄을 계속한다
export function runScript(plan: Plan, text: string, rooms: Rooms = new Map()): RunResult {
  const results: LineResult[] = []
  const last = { room: [...rooms.keys()].pop() ?? null }
  let cur = plan
  text.split('\n').forEach((rawLine, i) => {
    const line = clean(rawLine)
    if (!line) return
    let r: { plan: Plan; ok: boolean; msg: string }
    try { r = runLine(cur, rooms, line, last) } catch (e) { r = { plan: cur, ok: false, msg: `오류: ${(e as Error).message}` } }
    if (r.ok) cur = r.plan
    results.push({ line: i + 1, text: line, ok: r.ok, msg: r.msg })
  })
  const okN = results.filter((r) => r.ok).length
  return { plan: cur, rooms, results, summary: `${results.length}줄 중 ${okN}줄 성공${okN < results.length ? ` · ${results.length - okN}줄 취소` : ''}` }
}

// 짧은 장면 요약 (AI가 지금 상태를 볼 때. 좌표는 cm 정수)
export function inspectScene(plan: Plan, rooms: Rooms): string {
  const rs = [...rooms].map(([n, r]) => `${n} ${fmtRect(r)} @(${r.x0},${r.y0})`).join(' · ') || '없음'
  const fs = plan.furniture.map((f) => `${tname(f)}(${f.x},${f.y},${f.rot}°)`).join(' ') || '없음'
  return `방: ${rs}\n벽 ${plan.walls.length} · 문 ${plan.openings.filter((o) => o.kind === 'door').length} · 창 ${plan.openings.filter((o) => o.kind === 'window').length} · 가구 ${plan.furniture.length}\n가구: ${fs}`
}
