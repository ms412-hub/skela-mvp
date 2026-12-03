// 집 바깥·안쪽 판정과 층 규칙 (화면 없는 순수 계산, 단위 cm)
// 평면도의 벽 선분만 본다. 문·창문 자리도 벽으로 친다(집이 닫혀 있다고 보기 위해).
import type { Opening, Plan, Vec } from '../Plan.ts'

// p에서 (dx, dy) 방향으로 쏜 반직선이 벽 선분에 닿는지
function rayHitsWall(plan: Plan, p: Vec, dx: number, dy: number): boolean {
  for (const w of plan.walls) {
    const ex = w.b.x - w.a.x, ey = w.b.y - w.a.y
    const den = dx * ey - dy * ex
    if (Math.abs(den) < 1e-9) continue
    const qx = w.a.x - p.x, qy = w.a.y - p.y
    const t = (qx * ey - qy * ex) / den // 반직선 위 거리
    const u = (qx * dy - qy * dx) / den // 벽 위 위치 0~1
    if (t > 1e-6 && u >= -1e-6 && u <= 1 + 1e-6) return true
  }
  return false
}

// 집 바깥인가: 8방향 중 한 방향이라도 벽에 닿지 않고 빠져나가면 바깥
const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]]
export function isOutside(plan: Plan, p: Vec): boolean {
  if (!plan.walls.length) return true
  return DIRS.some(([dx, dy]) => !rayHitsWall(plan, p, dx, dy))
}

// 문·창문이 바깥벽에 있는가: 벽 양쪽 30cm 지점 중 한쪽이 바깥이면 바깥벽
export function isExteriorOpening(plan: Plan, o: Opening): boolean {
  const w = plan.walls.find((q) => q.id === o.wallId)
  if (!w) return false
  const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1
  const px = w.a.x + (w.b.x - w.a.x) * o.t, py = w.a.y + (w.b.y - w.a.y) * o.t
  const nx = -(w.b.y - w.a.y) / len, ny = (w.b.x - w.a.x) / len
  const off = w.thickness / 2 + 30
  return isOutside(plan, { x: px + nx * off, y: py + ny * off }) !== isOutside(plan, { x: px - nx * off, y: py - ny * off })
}

// 윗층용: 바깥벽의 문(현관 등)을 뺀다. 문이 있던 자리는 벽이 된다. 창문과 안쪽 문은 그대로
export function withoutExteriorDoors(plan: Plan): Plan {
  const openings = plan.openings.filter((o) => !(o.kind === 'door' && isExteriorOpening(plan, o)))
  return openings.length === plan.openings.length ? plan : { ...plan, openings }
}

// 층을 쌓아 그릴 때: 벽을 층 간격 높이까지 올려 층 사이 틈(층 간격 − 벽 높이)을 메운다. 화면용(저장 데이터는 그대로)
export function wallsToFloorGap(plan: Plan, floorGap: number): Plan {
  if (!plan.walls.some((w) => w.height < floorGap)) return plan
  return { ...plan, walls: plan.walls.map((w) => (w.height < floorGap ? { ...w, height: floorGap } : w)) }
}

// 템플릿 기준 점검용: 현관(바깥벽 문) 안쪽 통로(폭 100cm × 깊이 150cm)에 걸리는 가구 id 목록. 바닥 깔개(타일·러그)는 뺀다
const FLOOR_ITEM_TYPES = new Set(['tile', 'floortile', 'rug'])
export function entranceBlockers(plan: Plan): string[] {
  const out: string[] = []
  for (const o of plan.openings) {
    if (o.kind !== 'door' || !isExteriorOpening(plan, o)) continue
    const w = plan.walls.find((q) => q.id === o.wallId)
    if (!w) continue
    const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1
    const px = w.a.x + (w.b.x - w.a.x) * o.t, py = w.a.y + (w.b.y - w.a.y) * o.t
    const ux = (w.b.x - w.a.x) / len, uy = (w.b.y - w.a.y) / len
    let nx = -uy, ny = ux
    if (isOutside(plan, { x: px + nx * 40, y: py + ny * 40 })) { nx = -nx; ny = -ny } // 안쪽 방향
    for (const f of plan.furniture) {
      if (FLOOR_ITEM_TYPES.has(f.type)) continue
      const ex = f.rot % 180 === 0 ? f.w / 2 : f.d / 2, ey = f.rot % 180 === 0 ? f.d / 2 : f.w / 2
      const dx = f.x - px, dy = f.y - py
      const along = dx * ux + dy * uy, depth = dx * nx + dy * ny
      const ea = Math.abs(ux) > 0.5 ? ex : ey, ed = Math.abs(nx) > 0.5 ? ex : ey
      if (Math.abs(along) < 50 + ea && depth > -ed && depth < 150 + ed) out.push(f.id)
    }
  }
  return out
}
