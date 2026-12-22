// CAD 도면 그리기 (화면 API 없음, 단독 테스트 가능)
// 평면도를 CAD 프로그램처럼: 어두운 바탕, 흰 벽 + 빗금, 하늘색 문·창문, 노란 가구, 초록 치수선, 빨간 축선과 번호 동그라미, 방 이름·넓이.
// 결과는 SVG 글자. 화면(평면 보기 뒤 SVG)과 내보내기(SVG·PNG 파일)가 같은 것을 쓴다.
// 좌표는 평면도 그대로(cm, x 오른쪽 +, y 아래쪽 +) = SVG 좌표.
import * as P from '../Plan.ts'
import { CATALOG, type FurnitureType } from '../catalog.ts'
import { CATALOG_V2 } from './catalog2.ts'

export type CadTheme = 'dark' | 'print'
type Pal = { bg: string; wall: string; hatch: string; door: string; win: string; furn: string; furnHi: string; dim: string; axis: string; bubble: string; room: string; roomBox: string; text: string; line: string; sel: string }
export const CAD_PAL: Record<CadTheme, Pal> = {
  dark: { bg: '#1d232a', wall: '#f4f4f4', hatch: '#59636d', door: '#45d3e6', win: '#45d3e6', furn: '#e9c94b', furnHi: '#b79a33', dim: '#41e06f', axis: '#e0525a', bubble: '#41e06f', room: '#f4f4f4', roomBox: '#e9c94b', text: '#f4f4f4', line: '#ff6fd8', sel: '#ff9d2e' },
  print: { bg: '#ffffff', wall: '#111111', hatch: '#a3a3a3', door: '#1d6fb8', win: '#1d6fb8', furn: '#6b6b6b', furnHi: '#a8a8a8', dim: '#16823b', axis: '#c0392b', bubble: '#16823b', room: '#111111', roomBox: '#777777', text: '#111111', line: '#a0287a', sel: '#e07000' },
}
const FONT = `Pretendard, 'Noto Sans KR', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif`

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const f1 = (n: number) => String(Math.round(n * 10) / 10)
// 치수 글자: 건축 도면처럼 mm, 세 자리마다 쉼표 (350cm → 3,500)
export const mmText = (cm: number) => String(Math.round(cm * 10)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')

/* ───── 벽 테두리 ───── */
export function wallsBounds(plan: P.Plan): { x0: number; y0: number; x1: number; y1: number } | null {
  if (!plan.walls.length) return null
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const w of plan.walls) for (const p of wallCorners(w)) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y) }
  return { x0, y0, x1, y1 }
}
// 벽 직사각형 네 모서리 (양 끝을 두께 절반씩 늘린다: 3D와 같이 모서리가 메워진다)
export function wallCorners(w: P.Wall, ext = w.thickness / 2): P.Vec[] {
  const L = P.wallLength(w) || 1
  const ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L, nx = -uy, ny = ux, h = w.thickness / 2
  const a = { x: w.a.x - ux * ext, y: w.a.y - uy * ext }, b = { x: w.b.x + ux * ext, y: w.b.y + uy * ext }
  return [{ x: a.x + nx * h, y: a.y + ny * h }, { x: b.x + nx * h, y: b.y + ny * h }, { x: b.x - nx * h, y: b.y - ny * h }, { x: a.x - nx * h, y: a.y - ny * h }]
}

/* ───── 방 찾기: 벽으로 막힌 칸을 격자로 칠해서 찾는다 ───── */
export type Room = { name: string; area: number; at: P.Vec; cells: number }
type Raster = { x0: number; y0: number; cs: number; nx: number; ny: number; label: Int32Array; rooms: Room[] }
const rasterCache = new WeakMap<P.Plan, Raster>()

function segDist(px: number, py: number, a: P.Vec, b: P.Vec) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / l2)) : 0
  return Math.hypot(px - a.x - t * dx, py - a.y - t * dy)
}

// 가구로 방 이름 짐작
const ROOM_OF: Record<string, string> = {
  toilet: '욕실', bathtub: '욕실', basin: '욕실', tile: '욕실',
  counter: '주방', fridge: '주방', island: '주방', tallcab: '주방', upper: '주방', dining: '주방',
  bed: '침실', sofa: '거실', tv: '거실', desk: '서재', bookshelf: '서재',
  wardrobe: '드레스룸', rack: '드레스룸', dresser: '드레스룸', vanity: '드레스룸',
  washer: '다용도실', dryer: '다용도실', stairs: '계단실', stairsdown: '계단실',
}
const ROOM_ORDER = ['욕실', '침실', '주방', '거실', '서재', '드레스룸', '다용도실', '계단실']
export function roomName(types: string[]): string {
  const kinds = new Set(types.map((t) => ROOM_OF[t]).filter(Boolean))
  if (kinds.has('거실') && kinds.has('주방')) return '거실·주방'
  for (const k of ROOM_ORDER) if (kinds.has(k)) return k
  return '방'
}

function raster(plan: P.Plan): Raster | null {
  const hit = rasterCache.get(plan)
  if (hit) return hit
  const b = wallsBounds(plan)
  if (!b) return null
  const span = Math.max(b.x1 - b.x0, b.y1 - b.y0)
  const cs = Math.min(20, Math.max(4, span / 320))
  const x0 = b.x0 - cs * 3, y0 = b.y0 - cs * 3
  const nx = Math.ceil((b.x1 - b.x0) / cs) + 6, ny = Math.ceil((b.y1 - b.y0) / cs) + 6
  const N = nx * ny
  // wall: 벽 안(정확히), block: 벽 + 반 칸 여유(대각선 벽 틈으로 새지 않게)
  const wall = new Uint8Array(N), block = new Uint8Array(N)
  for (const w of plan.walls) {
    const h = w.thickness / 2, pad = h + cs * 0.75 + w.thickness / 2
    const ix0 = Math.max(0, Math.floor((Math.min(w.a.x, w.b.x) - pad - x0) / cs)), ix1 = Math.min(nx - 1, Math.ceil((Math.max(w.a.x, w.b.x) + pad - x0) / cs))
    const iy0 = Math.max(0, Math.floor((Math.min(w.a.y, w.b.y) - pad - y0) / cs)), iy1 = Math.min(ny - 1, Math.ceil((Math.max(w.a.y, w.b.y) + pad - y0) / cs))
    // 벽 끝을 두께 절반 늘린 선분으로 잰다 (모서리가 막히게)
    const L = P.wallLength(w) || 1, ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L
    const a = { x: w.a.x - ux * h, y: w.a.y - uy * h }, bb = { x: w.b.x + ux * h, y: w.b.y + uy * h }
    for (let iy = iy0; iy <= iy1; iy++) for (let ix = ix0; ix <= ix1; ix++) {
      const d = segDist(x0 + (ix + 0.5) * cs, y0 + (iy + 0.5) * cs, a, bb)
      const k = iy * nx + ix
      if (d <= h) wall[k] = 1
      if (d <= h + cs * 0.75) block[k] = 1
    }
  }
  // 막히지 않은 칸을 이어 칠하기 (4방향)
  const label = new Int32Array(N).fill(-1)
  const comps: { cells: number[]; outside: boolean }[] = []
  const stack: number[] = []
  for (let s = 0; s < N; s++) {
    if (block[s] || label[s] !== -1) continue
    const id = comps.length, cells: number[] = []
    let outside = false
    label[s] = id; stack.push(s)
    while (stack.length) {
      const k = stack.pop() as number
      cells.push(k)
      const ix = k % nx, iy = (k / nx) | 0
      if (ix === 0 || iy === 0 || ix === nx - 1 || iy === ny - 1) outside = true
      for (const q of [ix > 0 ? k - 1 : -1, ix < nx - 1 ? k + 1 : -1, iy > 0 ? k - nx : -1, iy < ny - 1 ? k + nx : -1]) {
        if (q >= 0 && !block[q] && label[q] === -1) { label[q] = id; stack.push(q) }
      }
    }
    comps.push({ cells, outside })
  }
  // 여유로 막았던 칸(벽은 아님)을 옆 방에 붙인다 → 넓이가 벽 안쪽 면 기준이 된다
  for (let pass = 0; pass < 3; pass++) {
    const add: [number, number][] = []
    for (let k = 0; k < N; k++) {
      if (wall[k] || label[k] !== -1) continue
      const ix = k % nx
      for (const q of [ix > 0 ? k - 1 : -1, ix < nx - 1 ? k + 1 : -1, k - nx, k + nx]) if (q >= 0 && q < N && label[q] !== -1) { add.push([k, label[q]]); break }
    }
    if (!add.length) break
    for (const [k, id] of add) { label[k] = id; comps[id].cells.push(k) }
  }
  // 벽까지 거리 (두 번 훑기): 이름표를 방에서 가장 넓은 자리에 둔다
  const INF = 1e9, dist = new Float32Array(N)
  for (let k = 0; k < N; k++) dist[k] = label[k] === -1 ? 0 : INF
  for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
    const k = iy * nx + ix
    if (!dist[k]) continue
    if (ix > 0) dist[k] = Math.min(dist[k], dist[k - 1] + 1)
    if (iy > 0) dist[k] = Math.min(dist[k], dist[k - nx] + 1)
  }
  for (let iy = ny - 1; iy >= 0; iy--) for (let ix = nx - 1; ix >= 0; ix--) {
    const k = iy * nx + ix
    if (!dist[k]) continue
    if (ix < nx - 1) dist[k] = Math.min(dist[k], dist[k + 1] + 1)
    if (iy < ny - 1) dist[k] = Math.min(dist[k], dist[k + nx] + 1)
  }
  const rooms: Room[] = []
  const roomOfComp = new Map<number, number>()
  comps.forEach((c, id) => {
    const area = (c.cells.length * cs * cs) / 10000
    if (c.outside || area < 1) return
    let best = c.cells[0]
    for (const k of c.cells) if (dist[k] > dist[best]) best = k
    roomOfComp.set(id, rooms.length)
    rooms.push({ name: '', area, at: { x: x0 + ((best % nx) + 0.5) * cs, y: y0 + (((best / nx) | 0) + 0.5) * cs }, cells: c.cells.length })
  })
  // 방 안의 가구로 이름, 같은 이름은 위·왼쪽부터 번호
  const types: string[][] = rooms.map(() => [])
  for (const f of plan.furniture) {
    const ix = Math.floor((f.x - x0) / cs), iy = Math.floor((f.y - y0) / cs)
    if (ix < 0 || iy < 0 || ix >= nx || iy >= ny) continue
    const r = roomOfComp.get(label[iy * nx + ix])
    if (r !== undefined) types[r].push(f.type)
  }
  rooms.forEach((r, i) => { r.name = roomName(types[i]) })
  const count = new Map<string, number>()
  for (const r of rooms) count.set(r.name, (count.get(r.name) ?? 0) + 1)
  const order = rooms.map((_, i) => i).sort((i, j) => rooms[i].at.y - rooms[j].at.y || rooms[i].at.x - rooms[j].at.x)
  const seen = new Map<string, number>()
  for (const i of order) { const n = rooms[i].name; if ((count.get(n) ?? 0) > 1) { const k = (seen.get(n) ?? 0) + 1; seen.set(n, k); rooms[i].name = `${n} ${k}` } }
  // 칸 번호 → 방 번호로 바꿔 둔다 (바깥·작은 칸은 -1)
  const lab = new Int32Array(N)
  for (let k = 0; k < N; k++) lab[k] = label[k] === -1 ? -1 : roomOfComp.get(label[k]) ?? -1
  const r: Raster = { x0, y0, cs, nx, ny, label: lab, rooms }
  rasterCache.set(plan, r)
  return r
}
export function findRooms(plan: P.Plan): Room[] { return raster(plan)?.rooms ?? [] }
// 점이 어느 방 안인지 (-1: 바깥·벽)
export function roomIndexAt(plan: P.Plan, p: P.Vec): number {
  const r = raster(plan)
  if (!r) return -1
  const ix = Math.floor((p.x - r.x0) / r.cs), iy = Math.floor((p.y - r.y0) / r.cs)
  if (ix < 0 || iy < 0 || ix >= r.nx || iy >= r.ny) return -1
  return r.label[iy * r.nx + ix]
}

// 방 하나의 바닥을 네모 여러 개로 (cm). 같은 줄의 칸을 이어 붙이고, 같은 폭으로 이어지는 줄은 하나로 합친다.
// 칸 가운데가 벽 안에 들면 벽 칸이라, 벽 면까지 빈틈이 없게 네모를 반 칸씩 넓힌다 (넓힌 곳은 벽 밑에 숨는다)
export type Rect = { x0: number; y0: number; x1: number; y1: number }
export function roomRects(plan: P.Plan, idx: number): Rect[] {
  const r = raster(plan)
  if (!r || idx < 0) return []
  const { nx, ny, cs, label } = r
  const out: Rect[] = []
  let open = new Map<string, { a: number; b: number; y0: number }>()
  const close = (k: { a: number; b: number; y0: number }, y1: number) => out.push({ x0: r.x0 + k.a * cs - cs / 2, x1: r.x0 + (k.b + 1) * cs + cs / 2, y0: r.y0 + k.y0 * cs - cs / 2, y1: r.y0 + y1 * cs + cs / 2 })
  for (let iy = 0; iy <= ny; iy++) {
    const next = new Map<string, { a: number; b: number; y0: number }>()
    if (iy < ny) {
      let ix = 0
      while (ix < nx) {
        if (label[iy * nx + ix] !== idx) { ix++; continue }
        const a = ix
        while (ix + 1 < nx && label[iy * nx + ix + 1] === idx) ix++
        const key = `${a},${ix}`
        next.set(key, open.get(key) ?? { a, b: ix, y0: iy })
        ix++
      }
    }
    for (const [key, k] of open) if (!next.has(key)) close(k, iy)
    open = next
  }
  return out
}

/* ───── 축선: 가로·세로 벽의 중심선 자리 (가까운 것은 하나로) ───── */
export function axisLines(plan: P.Plan): { xs: number[]; ys: number[] } {
  const xs: number[] = [], ys: number[] = []
  for (const w of plan.walls) {
    if (P.wallLength(w) < 60) continue
    if (Math.abs(w.a.x - w.b.x) < 1) xs.push((w.a.x + w.b.x) / 2)
    else if (Math.abs(w.a.y - w.b.y) < 1) ys.push((w.a.y + w.b.y) / 2)
  }
  const merge = (v: number[]) => {
    v.sort((a, b) => a - b)
    const out: number[][] = []
    for (const x of v) { const last = out[out.length - 1]; if (last && x - last[last.length - 1] < 30) last.push(x); else out.push([x]) }
    return out.map((g) => Math.round(g.reduce((s, x) => s + x, 0) / g.length))
  }
  return { xs: merge(xs), ys: merge(ys) }
}
// 축 이름: 세로 축 1, 2, 3 … / 가로 축 A, B, C …
export const axisName = (kind: 'x' | 'y', i: number) => (kind === 'x' ? String(i + 1) : i < 26 ? String.fromCharCode(65 + i) : `A${i - 25}`)

/* ───── 크기 단위: 큰 집은 글자·간격도 크게 ───── */
export function cadScale(plan: P.Plan) {
  const b = wallsBounds(plan) ?? P.planBounds(plan)
  return Math.max(1, Math.max(b.x1 - b.x0, b.y1 - b.y0) / 1100)
}
// 치수·축 번호·제목까지 들어가는 전체 테두리
export function cadExtent(plan: P.Plan, opts: { title?: boolean } = {}) {
  const k = cadScale(plan)
  const b = wallsBounds(plan) ?? P.planBounds(plan)
  const pb = P.planBounds(plan)
  const m = (DIM2 + BUB + BUB_R * 2) * k + 20 * k
  let x0 = Math.min(b.x0 - m, pb.x0 - 20), y0 = Math.min(b.y0 - m, pb.y0 - 20), x1 = Math.max(b.x1 + m, pb.x1 + 20), y1 = Math.max(b.y1 + m, pb.y1 + 20)
  for (const a of plan.annos ?? []) for (const p of a.kind === 'text' ? [a.at] : [a.a, a.b]) { x0 = Math.min(x0, p.x - 60 * k); y0 = Math.min(y0, p.y - 60 * k); x1 = Math.max(x1, p.x + 60 * k); y1 = Math.max(y1, p.y + 60 * k) }
  if (opts.title) y1 += 90 * k
  return { x0, y0, x1, y1 }
}
const DIM1 = 70, DIM2 = 130, BUB = 70, BUB_R = 26, TXT = 21

/* ───── 치수선 ───── */
// a→b를 off만큼 옆으로 띄운 치수선. 옆 방향 n = (u.y, -u.x): 왼→오른쪽으로 재면 위쪽이 +
export function dimGeom(a: P.Vec, b: P.Vec, off: number) {
  const L = P.dist(a, b) || 1, ux = (b.x - a.x) / L, uy = (b.y - a.y) / L, nx = uy, ny = -ux
  const A = { x: a.x + nx * off, y: a.y + ny * off }, B = { x: b.x + nx * off, y: b.y + ny * off }
  let ang = (Math.atan2(uy, ux) * 180) / Math.PI
  // 글자가 거꾸로 서지 않게 (세로 치수는 아래→위로 읽게)
  const flip = ang > 89.5 || ang < -90.5
  if (flip) { ang += 180; if (ang > 180) ang -= 360 }
  return { A, B, n: { x: nx, y: ny }, u: { x: ux, y: uy }, len: L, ang, flip }
}
function dimSvg(a: P.Vec, b: P.Vec, off: number, k: number, color: string, attrs = '') {
  const g = dimGeom(a, b, off)
  if (g.len < 1) return ''
  const s = Math.sign(off) || 1, gap = 6 * k, over = 8 * k, tick = 7 * k
  const e1a = { x: a.x + g.n.x * s * gap, y: a.y + g.n.y * s * gap }, e1b = { x: g.A.x + g.n.x * s * over, y: g.A.y + g.n.y * s * over }
  const e2a = { x: b.x + g.n.x * s * gap, y: b.y + g.n.y * s * gap }, e2b = { x: g.B.x + g.n.x * s * over, y: g.B.y + g.n.y * s * over }
  // 건축 치수 끝 표시: 45° 빗금
  const tx = (g.u.x + g.n.x) * tick, ty = (g.u.y + g.n.y) * tick
  const ext = Math.abs(off) > gap ? `M${f1(e1a.x)} ${f1(e1a.y)}L${f1(e1b.x)} ${f1(e1b.y)}M${f1(e2a.x)} ${f1(e2a.y)}L${f1(e2b.x)} ${f1(e2b.y)}` : ''
  const d = `${ext}M${f1(g.A.x - g.u.x * over)} ${f1(g.A.y - g.u.y * over)}L${f1(g.B.x + g.u.x * over)} ${f1(g.B.y + g.u.y * over)}M${f1(g.A.x - tx)} ${f1(g.A.y - ty)}L${f1(g.A.x + tx)} ${f1(g.A.y + ty)}M${f1(g.B.x - tx)} ${f1(g.B.y - ty)}L${f1(g.B.x + tx)} ${f1(g.B.y + ty)}`
  const mid = { x: (g.A.x + g.B.x) / 2, y: (g.A.y + g.B.y) / 2 }
  // 글자는 치수선 위(화면에서 위나 왼쪽)에
  const up = g.flip ? -1 : 1
  const tp = { x: mid.x + g.n.x * up * 5 * k, y: mid.y + g.n.y * up * 5 * k }
  const fs = TXT * 0.82 * k
  return `<g ${attrs}><path d="${d}" stroke="${color}" fill="none" vector-effect="non-scaling-stroke" stroke-width="1"/><text x="${f1(tp.x)}" y="${f1(tp.y)}" font-size="${f1(fs)}" fill="${color}" text-anchor="middle" transform="rotate(${f1(g.ang)} ${f1(tp.x)} ${f1(tp.y)})">${mmText(g.len)}</text></g>`
}

/* ───── 가구: 카탈로그의 상자를 위에서 본 모양 그대로 ───── */
const TYPES = new Map<string, FurnitureType>([...CATALOG, ...CATALOG_V2].map((t) => [t.id, t]))
const SKIP_FURN = new Set(['tile', 'floortile', 'pendant'])
function furnSvg(f: P.Furniture, pal: Pal, hi: boolean) {
  if (SKIP_FURN.has(f.type)) return ''
  const t = TYPES.get(f.type)
  const col = hi ? pal.sel : pal.furn
  const sw = hi ? 2 : 1
  const parts: string[] = []
  const outline = `<rect x="${f1(-f.w / 2)}" y="${f1(-f.d / 2)}" width="${f1(f.w)}" height="${f1(f.d)}" fill="none" stroke="${col}" stroke-width="${sw}" vector-effect="non-scaling-stroke"${f.type === 'rug' ? ' stroke-dasharray="6 4"' : ''}/>`
  parts.push(outline)
  if (t && f.type !== 'rug') {
    const sx = f.w / t.w, sz = f.d / t.d, fx = (f as P.Furniture & { flip?: boolean }).flip ? -1 : 1
    const seen = new Set<string>()
    for (const b of t.boxes) {
      if (b.w <= 8 && b.d <= 8) continue // 다리
      if (b.y + b.h <= 0) continue
      const w = b.w * sx, d = b.d * sz, x = fx * b.x * sx - w / 2, y = b.z * sz - d / 2
      if (Math.abs(w - f.w) < 2 && Math.abs(d - f.d) < 2) continue // 바깥 테두리와 같은 상자
      const key = `${Math.round(x)},${Math.round(y)},${Math.round(w)},${Math.round(d)}`
      if (seen.has(key)) continue
      seen.add(key)
      const high = b.y >= 140 // 높이 달린 것(상부장 등)은 점선
      parts.push(`<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(d)}" fill="none" stroke="${hi ? pal.sel : pal.furnHi}" stroke-width="1" vector-effect="non-scaling-stroke"${high ? ' stroke-dasharray="5 4"' : ''}/>`)
    }
  }
  if (f.type === 'stairs' || f.type === 'stairsdown') {
    // 오르는 방향 화살표: 앞(+y)에서 뒤(-y)로
    const L = f.d * 0.42
    parts.push(`<path d="M0 ${f1(L)}L0 ${f1(-L)}M${f1(-f.w * 0.12)} ${f1(-L + f.w * 0.16)}L0 ${f1(-L)}L${f1(f.w * 0.12)} ${f1(-L + f.w * 0.16)}" fill="none" stroke="${col}" stroke-width="1" vector-effect="non-scaling-stroke"/>`)
  }
  if (f.type === 'plant') parts.push(`<circle r="${f1(Math.min(f.w, f.d) * 0.42)}" fill="none" stroke="${col}" stroke-width="1" vector-effect="non-scaling-stroke"/>`)
  return `<g data-id="${esc(f.id)}" transform="translate(${f1(f.x)} ${f1(f.y)}) rotate(${f1(f.rot)})">${parts.join('')}</g>`
}

/* ───── 문·창문 ───── */
function openingSvg(plan: P.Plan, o: P.Opening, pal: Pal, hi: boolean) {
  const w = plan.walls.find((q) => q.id === o.wallId)
  if (!w) return { cut: '', draw: '' }
  const L = P.wallLength(w) || 1, ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L, nx = -uy, ny = ux, h = w.thickness / 2
  const c = { x: w.a.x + (w.b.x - w.a.x) * o.t, y: w.a.y + (w.b.y - w.a.y) * o.t }
  const s0 = { x: c.x - ux * o.width / 2, y: c.y - uy * o.width / 2 }, s1 = { x: c.x + ux * o.width / 2, y: c.y + uy * o.width / 2 }
  const pt = (p: P.Vec, k: number) => `${f1(p.x + nx * k)} ${f1(p.y + ny * k)}`
  // 벽을 지우는 자리 (테두리 선까지 덮게 바탕색 선도 같이)
  const cut = `<path d="M${pt(s0, h)}L${pt(s1, h)}L${pt(s1, -h)}L${pt(s0, -h)}Z" fill="${pal.bg}" stroke="${pal.bg}" stroke-width="3" vector-effect="non-scaling-stroke"/>`
  const col = hi ? pal.sel : o.kind === 'door' ? pal.door : pal.win
  const sw = hi ? 2 : 1
  const jamb = `M${pt(s0, h)}L${pt(s0, -h)}M${pt(s1, h)}L${pt(s1, -h)}`
  let draw = `<path d="${jamb}" stroke="${pal.wall}" stroke-width="1" fill="none" vector-effect="non-scaling-stroke"/>`
  if (o.kind === 'window') {
    draw += `<path d="M${pt(s0, h)}L${pt(s1, h)}M${pt(s0, 0)}L${pt(s1, 0)}M${pt(s0, -h)}L${pt(s1, -h)}" stroke="${col}" stroke-width="${sw}" fill="none" vector-effect="non-scaling-stroke"/>`
  } else {
    // 문은 방 안쪽으로 열린다: 한쪽만 방이면 그쪽, 둘 다 방이면 a→b의 왼쪽(+n)
    const probe = Math.max(30, h + 20)
    const inP = roomIndexAt(plan, { x: c.x + nx * probe, y: c.y + ny * probe }) >= 0, inN = roomIndexAt(plan, { x: c.x - nx * probe, y: c.y - ny * probe }) >= 0
    const side = inP || !inN ? 1 : -1
    const r = o.width
    const hinge = { x: s0.x + nx * side * h, y: s0.y + ny * side * h }
    const leaf = { x: hinge.x + nx * side * r, y: hinge.y + ny * side * r }
    const end = { x: s1.x + nx * side * h, y: s1.y + ny * side * h }
    // 호의 방향: 경첩을 중심으로 leaf → end
    const cross = (leaf.x - hinge.x) * (end.y - hinge.y) - (leaf.y - hinge.y) * (end.x - hinge.x)
    draw += `<path d="M${f1(hinge.x)} ${f1(hinge.y)}L${f1(leaf.x)} ${f1(leaf.y)}" stroke="${col}" stroke-width="${hi ? 2 : 1.4}" fill="none" vector-effect="non-scaling-stroke"/>`
    draw += `<path d="M${f1(leaf.x)} ${f1(leaf.y)}A${f1(r)} ${f1(r)} 0 0 ${cross > 0 ? 1 : 0} ${f1(end.x)} ${f1(end.y)}" stroke="${col}" stroke-width="${sw}" fill="none" stroke-dasharray="${hi ? '' : '4 3'}" vector-effect="non-scaling-stroke"/>`
  }
  return { cut, draw }
}

/* ───── 도면 표시(치수·글씨·선) ───── */
export function annoSvg(a: P.Anno, pal: Pal, k: number, hi: boolean) {
  const attrs = `data-anno="${esc(a.id)}"`
  if (a.kind === 'dim') return dimSvg(a.a, a.b, a.off, k, hi ? pal.sel : pal.dim, attrs)
  if (a.kind === 'line') return `<path ${attrs} d="M${f1(a.a.x)} ${f1(a.a.y)}L${f1(a.b.x)} ${f1(a.b.y)}" stroke="${hi ? pal.sel : pal.line}" stroke-width="${hi ? 2.5 : 1.5}" fill="none" vector-effect="non-scaling-stroke"/>`
  return `<text ${attrs} x="${f1(a.at.x)}" y="${f1(a.at.y)}" font-size="${f1(a.size)}" fill="${hi ? pal.sel : pal.text}" dominant-baseline="middle"${hi ? ` stroke="${pal.sel}" stroke-width="0.6"` : ''}>${esc(a.text)}</text>`
}
// 글씨가 차지하는 대략의 너비 (한글은 글자 높이만큼, 영문·숫자는 0.6배)
export const textWidth = (t: string, size: number) => [...t].reduce((s, ch) => s + (/[ㄱ-힝]/.test(ch) ? 1 : 0.6) * size, 0)

// 점 p 근처의 도면 표시 (tol: cm)
export function hitAnno(plan: P.Plan, p: P.Vec, tol: number): string | null {
  let best: { id: string; d: number } | null = null
  for (const a of plan.annos ?? []) {
    let d = Infinity
    if (a.kind === 'line') d = segDist(p.x, p.y, a.a, a.b)
    else if (a.kind === 'dim') { const g = dimGeom(a.a, a.b, a.off); d = segDist(p.x, p.y, g.A, g.B) }
    else {
      const w = textWidth(a.text, a.size)
      const dx = Math.max(a.at.x - p.x, 0, p.x - (a.at.x + w)), dy = Math.max(Math.abs(p.y - a.at.y) - a.size * 0.6, 0)
      d = Math.hypot(dx, dy)
    }
    if (d <= tol && (!best || d < best.d)) best = { id: a.id, d }
  }
  return best?.id ?? null
}

/* ───── 전체 그리기 ───── */
export type CadSel = { kind: string; id: string } | null
export type CadOpts = { theme: CadTheme; title?: string; sel?: CadSel; annosOnly?: boolean }

export function cadDefs(theme: CadTheme) {
  const pal = CAD_PAL[theme]
  return `<defs><pattern id="cad-hatch-${theme}" patternUnits="userSpaceOnUse" width="9" height="9" patternTransform="rotate(45)"><rect width="9" height="9" fill="${pal.bg}"/><line x1="0" y1="0" x2="0" y2="9" stroke="${pal.hatch}" stroke-width="1.6"/></pattern></defs>`
}

// SVG 안쪽 내용 (<g>). 화면은 viewBox를 카메라에 맞추고, 내보내기는 cadDocument로 감싼다
export function cadBody(plan: P.Plan, o: CadOpts): string {
  const pal = CAD_PAL[o.theme]
  const k = cadScale(plan)
  const sel = o.sel ?? null
  const out: string[] = [`<g font-family="${FONT}">`]
  const annos = (plan.annos ?? []).map((a) => annoSvg(a, pal, k, sel?.kind === 'anno' && sel.id === a.id)).join('')
  if (o.annosOnly) return `<g font-family="${FONT}">${annos}</g>`
  const wb = wallsBounds(plan)
  // 1) 축선 (가장 아래)
  const ax = axisLines(plan)
  if (wb) {
    const t0 = wb.y0 - (DIM2 + BUB) * k, t1 = wb.y1 + (DIM2 + BUB) * k, l0 = wb.x0 - (DIM2 + BUB) * k, l1 = wb.x1 + (DIM2 + BUB) * k
    let d = ''
    for (const x of ax.xs) d += `M${f1(x)} ${f1(t0)}L${f1(x)} ${f1(t1)}`
    for (const y of ax.ys) d += `M${f1(l0)} ${f1(y)}L${f1(l1)} ${f1(y)}`
    out.push(`<path d="${d}" stroke="${pal.axis}" stroke-width="0.8" stroke-dasharray="18 5 3 5" fill="none" opacity="0.55" vector-effect="non-scaling-stroke"/>`)
  }
  // 2) 가구
  out.push(plan.furniture.map((f) => furnSvg(f, pal, sel?.kind === 'furniture' && sel.id === f.id)).join(''))
  // 3) 벽: 테두리 선 → 그 위에 빗금 면(겹친 곳의 안쪽 선이 덮여서 바깥 테두리만 남는다)
  const polys = plan.walls.map((w) => `M${wallCorners(w).map((p) => `${f1(p.x)} ${f1(p.y)}`).join('L')}Z`)
  out.push(`<path d="${polys.join('')}" fill="none" stroke="${pal.wall}" stroke-width="2.4" stroke-linejoin="miter" vector-effect="non-scaling-stroke"/>`)
  out.push(`<path d="${polys.join('')}" fill="url(#cad-hatch-${o.theme})" stroke="none"/>`)
  const selWall = sel?.kind === 'wall' ? plan.walls.find((w) => w.id === sel.id) : undefined
  if (selWall) out.push(`<path d="M${wallCorners(selWall).map((p) => `${f1(p.x)} ${f1(p.y)}`).join('L')}Z" fill="${pal.sel}" fill-opacity="0.35" stroke="${pal.sel}" stroke-width="2" vector-effect="non-scaling-stroke"/>`)
  // 4) 문·창문
  const ops = plan.openings.map((q) => openingSvg(plan, q, pal, sel?.kind === 'opening' && sel.id === q.id))
  out.push(ops.map((q) => q.cut).join(''), ops.map((q) => q.draw).join(''))
  // 5) 방 이름·넓이
  for (const r of findRooms(plan)) {
    const fs = TXT * k, w = textWidth(r.name, fs) + 14 * k
    out.push(`<g><rect x="${f1(r.at.x - w / 2)}" y="${f1(r.at.y - fs * 1.25)}" width="${f1(w)}" height="${f1(fs * 1.5)}" fill="${pal.bg}" fill-opacity="0.75" stroke="${pal.roomBox}" stroke-width="1" vector-effect="non-scaling-stroke"/><text x="${f1(r.at.x)}" y="${f1(r.at.y - fs * 0.5)}" font-size="${f1(fs)}" fill="${pal.room}" text-anchor="middle" dominant-baseline="middle" font-weight="600">${esc(r.name)}</text><text x="${f1(r.at.x)}" y="${f1(r.at.y + fs * 0.85)}" font-size="${f1(fs * 0.78)}" fill="${pal.room}" text-anchor="middle" dominant-baseline="middle" opacity="0.85">${r.area.toFixed(1)} m²</text></g>`)
  }
  // 6) 바깥 치수 (위·왼쪽: 축 사이 + 전체 / 아래·오른쪽: 전체) + 축 번호 동그라미
  if (wb) {
    const xs = ax.xs, ys = ax.ys
    for (let i = 0; i + 1 < xs.length; i++) out.push(dimSvg({ x: xs[i], y: wb.y0 }, { x: xs[i + 1], y: wb.y0 }, DIM1 * k, k, pal.dim))
    for (let i = 0; i + 1 < ys.length; i++) out.push(dimSvg({ x: wb.x0, y: ys[i + 1] }, { x: wb.x0, y: ys[i] }, DIM1 * k, k, pal.dim))
    // 전체 치수: 처음 축 ~ 마지막 축 (축 사이 치수의 합과 같게). 축이 모자라면 벽 바깥 면
    const gx0 = xs.length > 1 ? xs[0] : wb.x0, gx1 = xs.length > 1 ? xs[xs.length - 1] : wb.x1
    const gy0 = ys.length > 1 ? ys[0] : wb.y0, gy1 = ys.length > 1 ? ys[ys.length - 1] : wb.y1
    out.push(dimSvg({ x: gx0, y: wb.y0 }, { x: gx1, y: wb.y0 }, DIM2 * k, k, pal.dim))
    out.push(dimSvg({ x: wb.x0, y: gy1 }, { x: wb.x0, y: gy0 }, DIM2 * k, k, pal.dim))
    out.push(dimSvg({ x: gx1, y: wb.y1 }, { x: gx0, y: wb.y1 }, DIM1 * k, k, pal.dim))
    out.push(dimSvg({ x: wb.x1, y: gy0 }, { x: wb.x1, y: gy1 }, DIM1 * k, k, pal.dim))
    const R = BUB_R * k, far = (DIM2 + BUB) * k + R
    const bub = (x: number, y: number, t: string) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(R)}" fill="${pal.bg}" stroke="${pal.bubble}" stroke-width="1.2" vector-effect="non-scaling-stroke"/><text x="${f1(x)}" y="${f1(y)}" font-size="${f1(R * 1.05)}" fill="${pal.text}" text-anchor="middle" dominant-baseline="central">${t}</text>`
    xs.forEach((x, i) => out.push(bub(x, wb.y0 - far, axisName('x', i)) + bub(x, wb.y1 + far, axisName('x', i))))
    ys.forEach((y, i) => out.push(bub(wb.x0 - far, y, axisName('y', i)) + bub(wb.x1 + far, y, axisName('y', i))))
    // 방위 (오른쪽 위)
    const cx = wb.x1 + far, cy = wb.y0 - far, r2 = R * 1.1
    out.push(`<g transform="translate(${f1(cx)} ${f1(cy + r2 * 0.6)})"><circle r="${f1(r2)}" fill="none" stroke="${pal.text}" stroke-width="1" vector-effect="non-scaling-stroke"/><path d="M0 ${f1(-r2)}L${f1(r2 * 0.38)} ${f1(r2 * 0.6)}L0 ${f1(r2 * 0.3)}Z" fill="${pal.text}"/><text y="${f1(-r2 * 1.35)}" font-size="${f1(R * 0.9)}" fill="${pal.text}" text-anchor="middle">N</text></g>`)
  }
  // 7) 사용자가 그린 치수·글씨·선
  out.push(annos)
  // 8) 제목 (아래 가운데, 밑줄)
  if (o.title && wb) {
    const fs = TXT * 1.5 * k, cx = (wb.x0 + wb.x1) / 2, y = wb.y1 + (DIM2 + BUB) * k + BUB_R * 2 * k + 50 * k, tw = textWidth(o.title, fs)
    out.push(`<text x="${f1(cx)}" y="${f1(y)}" font-size="${f1(fs)}" fill="${pal.text}" text-anchor="middle" font-weight="700">${esc(o.title)}</text><path d="M${f1(cx - tw / 2 - 10 * k)} ${f1(y + 10 * k)}L${f1(cx + tw / 2 + 10 * k)} ${f1(y + 10 * k)}M${f1(cx - tw / 2 - 10 * k)} ${f1(y + 15 * k)}L${f1(cx + tw / 2 + 10 * k)} ${f1(y + 15 * k)}" stroke="${pal.text}" stroke-width="1" vector-effect="non-scaling-stroke"/>`)
  }
  out.push('</g>')
  return out.join('')
}

// 파일로 저장할 SVG 한 장. pxPerCm: 그림 크기 (1cm당 px)
export function cadDocument(plan: P.Plan, o: CadOpts, pxPerCm = 1) {
  const e = cadExtent(plan, { title: !!o.title })
  const w = e.x1 - e.x0, h = e.y1 - e.y0
  const W = Math.round(w * pxPerCm), H = Math.round(h * pxPerCm)
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${f1(e.x0)} ${f1(e.y0)} ${f1(w)} ${f1(h)}">${cadDefs(o.theme)}<rect x="${f1(e.x0)}" y="${f1(e.y0)}" width="${f1(w)}" height="${f1(h)}" fill="${CAD_PAL[o.theme].bg}"/>${cadBody(plan, o)}</svg>`, width: W, height: H }
}

/* ───── 그리기 도우미 ───── */
// 시작점에서 마우스 쪽으로 정확히 len만큼 (숫자로 길이 입력)
export function pointAtLength(start: P.Vec, toward: P.Vec, len: number): P.Vec {
  const d = P.dist(start, toward)
  if (d < 1e-6) return { x: Math.round(start.x + len), y: start.y }
  return { x: Math.round(start.x + ((toward.x - start.x) / d) * len), y: Math.round(start.y + ((toward.y - start.y) / d) * len) }
}
// 치수선 띄우기: 세 번째 점이 치수 a→b에서 옆으로 얼마나 떨어졌는지
export function dimOffsetFor(a: P.Vec, b: P.Vec, p: P.Vec) {
  const g = dimGeom(a, b, 0)
  return Math.round((p.x - a.x) * g.n.x + (p.y - a.y) * g.n.y)
}

// 입면도 높이 표시: 땅(±0), 각 층 바닥, 맨 위(지붕 꼭대기)
export function levelMarks(floors: number, gap: number, top: number) {
  const out: { h: number; label: string }[] = [{ h: 0, label: '±0' }]
  for (let i = 1; i < floors; i++) out.push({ h: i * gap, label: `${i + 1}FL +${mmText(i * gap)}` })
  out.push({ h: top, label: `최고 +${mmText(top)}` })
  out[0].label = '1FL ±0'
  return out
}
