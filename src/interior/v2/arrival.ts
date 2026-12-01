// 층을 옮겨 도착했을 때 바라볼 방향을 고른다 (화면 없는 순수 계산, 단위 cm).
// 계단 앞에 서서 계단을 등지는 방향(preferredYaw)이 벽에 막혀 있으면, 앞이 가장 트인 방향으로 돌려서 도착 직후 벽만 보이지 않게 한다.
// yaw 규칙은 걷기 화면과 같다: 앞쪽 = (-sin yaw, -cos yaw)

export type Solid = { cx: number; cz: number; hw: number; hd: number; c: number; s: number }

const hit = (solids: Solid[], x: number, z: number) => {
  for (const w of solids) {
    const dx = x - w.cx, dz = z - w.cz
    const lx = w.c * dx + w.s * dz, lz = -w.s * dx + w.c * dz
    if (Math.abs(lx) < w.hw && Math.abs(lz) < w.hd) return true
  }
  return false
}

// (x, z)에서 yaw 방향으로 벽에 닿기까지 거리. 최대 max까지만 본다
export function freeDistance(solids: Solid[], x: number, z: number, yaw: number, max = 1500, step = 5): number {
  const dx = -Math.sin(yaw), dz = -Math.cos(yaw)
  for (let d = step; d <= max; d += step) if (hit(solids, x + dx * d, z + dz * d)) return d
  return max
}

const SPREAD = (20 * Math.PI) / 180
// 시야 폭을 함께 본다: 가운데와 좌우 20°에서 가장 짧은 거리(벽 모서리를 스치는 방향을 피한다)
const openness = (solids: Solid[], x: number, z: number, yaw: number, cap: number) =>
  Math.min(cap, freeDistance(solids, x, z, yaw, cap), freeDistance(solids, x, z, yaw - SPREAD, cap), freeDistance(solids, x, z, yaw + SPREAD, cap))

const angDiff = (a: number, b: number) => Math.abs(((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI)

// preferredYaw 앞이 minOpen(cm) 이상 트여 있으면 그대로, 아니면 가장 트인 방향(비슷하면 preferredYaw에 가까운 쪽)
export function arrivalYaw(solids: Solid[], x: number, z: number, preferredYaw: number, minOpen = 250, cap = 800): number {
  if (openness(solids, x, z, preferredYaw, cap) >= minOpen) return preferredYaw
  let best = preferredYaw, bestOpen = -1
  for (let i = 0; i < 24; i++) {
    const yaw = preferredYaw + (i * Math.PI * 2) / 24
    const o = openness(solids, x, z, yaw, cap)
    if (o > bestOpen + 1e-9 || (Math.abs(o - bestOpen) < 1e-9 && angDiff(yaw, preferredYaw) < angDiff(best, preferredYaw))) { best = yaw; bestOpen = o }
  }
  return best
}
