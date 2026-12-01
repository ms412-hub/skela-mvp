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

// 시선 길이와 위아래 각도는 그대로 두고, 평면 방향만 yawAbs(평면 각도, atan2(y, x))로 맞춘다
export function aimYaw(c: VCamera, yawAbs: number): VCamera {
  const dh = c.target.h - c.pos.h
  const lh = Math.hypot(c.target.x - c.pos.x, c.target.y - c.pos.y)
  return { ...c, target: { x: c.pos.x + Math.cos(yawAbs) * lh, y: c.pos.y + Math.sin(yawAbs) * lh, h: c.pos.h + dh } }
}
// 원근 카메라의 방향 손잡이(동그란 점)가 놓이는 자리: 카메라 앞 distance(cm) 지점 (시선이 더 짧으면 보는 점)
export function aimHandle(c: VCamera, distance = 160): { x: number; y: number; h: number } {
  const dx = c.target.x - c.pos.x, dy = c.target.y - c.pos.y, dh = c.target.h - c.pos.h
  const L = Math.hypot(dx, dy, dh)
  if (L < 1e-6) return { ...c.pos }
  const k = Math.min(1, distance / L)
  return { x: c.pos.x + dx * k, y: c.pos.y + dy * k, h: c.pos.h + dh * k }
}
