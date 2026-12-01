import test from 'node:test'
import assert from 'node:assert/strict'
import { turnCamera, turnCameraBy, angleDelta, slideCamera, aimYaw, aimHandle } from '../src/interior/v2/cameraAim.ts'
import type { VCamera } from '../src/interior/v2/camera.ts'

const cam = (): VCamera => ({ pos: { x: 100, y: 100, h: 160 }, target: { x: 100, y: 0, h: 160 } } as VCamera) // 위(-y)를 본다
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`)

test('오른쪽으로 끌면 오른쪽(+x)을 본다, 거리·높이는 그대로', () => {
  const k = 0.004, px = Math.PI / 2 / k
  const c = turnCamera(cam(), px, 0)
  near(c.target.x, 200); near(c.target.y, 100); near(c.target.h, 160)
  near(c.pos.x, 100)
})
test('위로 끌면 위를 보고, 끌어도 시선 길이는 같다', () => {
  const c = turnCamera(cam(), 0, -100)
  assert.ok(c.target.h > 160)
  near(Math.hypot(c.target.x - 100, c.target.y - 100, c.target.h - 160), 100)
})
test('아래로 너무 많이 끌어도 수직(±80°)을 넘지 않는다', () => {
  const c = turnCamera(cam(), 0, 100000)
  const lh = Math.hypot(c.target.x - 100, c.target.y - 100)
  assert.ok(Math.atan2(c.target.h - 160, lh) >= -1.4001)
})
test('보는 점과 같은 자리인 카메라도 오류 없이 돈다', () => {
  const c = turnCamera({ pos: { x: 0, y: 0, h: 100 }, target: { x: 0, y: 0, h: 100 } } as VCamera, 50, 20)
  assert.ok(Number.isFinite(c.target.x) && Number.isFinite(c.target.h))
})
test('옮기기는 높이를 바꾸지 않고 카메라와 보는 점을 같이 옮긴다', () => {
  const c = slideCamera(cam(), 30, -20)
  assert.deepEqual([c.pos.x, c.pos.y, c.pos.h, c.target.x, c.target.y, c.target.h], [130, 80, 160, 130, -20, 160])
})

test('마우스를 카메라 둘레로 돌린 각도만큼 시선이 따라간다 (커서가 있는 쪽을 본다)', () => {
  const c = cam() // 위(-y)를 본다
  // 카메라(100,100) 기준으로 커서가 위(100,0) → 오른쪽(200,100)으로 움직임: 시계 방향 90°
  const a0 = Math.atan2(0 - 100, 100 - 100), a1 = Math.atan2(100 - 100, 200 - 100)
  const d = angleDelta(a0, a1)
  near(d, Math.PI / 2)
  const t = turnCameraBy(c, d, 0)
  near(t.target.x, 200); near(t.target.y, 100)
})
test('각도 차이는 ±180° 안으로 접힌다', () => {
  near(angleDelta(3.0, -3.0), 2 * Math.PI - 6.0)
  near(angleDelta(-3.0, 3.0), -(2 * Math.PI - 6.0))
})

test('방향 손잡이: 카메라 앞 160cm, 시선이 더 짧으면 보는 점', () => {
  const far = { pos: { x: 100, y: 100, h: 160 }, target: { x: 100, y: -900, h: 160 } } as VCamera
  const h = aimHandle(far)
  near(h.x, 100); near(h.y, -60); near(h.h, 160)
  const s = aimHandle({ pos: { x: 0, y: 0, h: 100 }, target: { x: 50, y: 0, h: 100 } } as VCamera)
  near(s.x, 50)
})
test('aimYaw: 방향만 바꾸고 시선 길이·높이는 유지', () => {
  const c = aimYaw({ pos: { x: 0, y: 0, h: 100 }, target: { x: 0, y: -300, h: 160 } } as VCamera, 0) // +x를 본다
  near(c.target.x, 300); near(c.target.y, 0); near(c.target.h, 160)
})
