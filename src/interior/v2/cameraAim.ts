// 가상 카메라를 마우스로 돌리고 옮기는 계산 (화면 없는 순수 함수, 단위 cm).
// 평면 좌표는 x 오른쪽 +, y 아래쪽 + (위에서 본 화면과 같다). h는 높이.
import type { VCamera } from './camera.ts'

const K = 0.004 // 라디안/픽셀

// 카메라 자리는 그대로 두고 보는 점을 돌린다. yawRad: 평면에서 시계 방향(+)으로 돌릴 각도, dPitchRad: 위로 보는 각도(+)
export function turnCameraBy(c: VCamera, yawRad: number, dPitchRad: number): VCamera {
  const vx = c.target.x - c.pos.x, vy = c.target.y - c.pos.y, dh = c.target.h - c.pos.h
  let lh = Math.hypot(vx, vy)
  const ux = lh > 1e-6 ? vx / lh : 0, uy = lh > 1e-6 ? vy / lh : -1
  if (lh <= 1e-6) lh = 0
  const len = Math.hypot(lh, dh) || 1
  const ct = Math.cos(yawRad), st = Math.sin(yawRad)
  const rx = ux * ct - uy * st, ry = ux * st + uy * ct
  const phi = Math.max(-1.4, Math.min(1.4, Math.atan2(dh, lh) + dPitchRad))
  const horiz = len * Math.cos(phi)
  return { ...c, target: { x: c.pos.x + rx * horiz, y: c.pos.y + ry * horiz, h: c.pos.h + len * Math.sin(phi) } }
}

// 화면에서 끈 픽셀 → 돌림: 오른쪽으로 끌면 오른쪽(평면에서 시계 방향), 위로 끌면 위를 본다
export const turnCamera = (c: VCamera, dxPx: number, dyPx: number, k = K): VCamera => turnCameraBy(c, dxPx * k, -dyPx * k)

// 카메라 자리에서 본 방향(평면 각도, 시계 방향이 +)이 a0에서 a1로 바뀐 만큼 (-π, π]
export function angleDelta(a0: number, a1: number): number {
  let d = a1 - a0
  while (d > Math.PI) d -= Math.PI * 2
  while (d <= -Math.PI) d += Math.PI * 2
  return d
}

// 카메라와 보는 점을 같이 바닥 위에서 (ddx, ddy)만큼 옮긴다 (높이는 그대로)
export function slideCamera(c: VCamera, ddx: number, ddy: number): VCamera {
  return { ...c, pos: { ...c.pos, x: c.pos.x + ddx, y: c.pos.y + ddy }, target: { ...c.target, x: c.target.x + ddx, y: c.target.y + ddy } }
}
