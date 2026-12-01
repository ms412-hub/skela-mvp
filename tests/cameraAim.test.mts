import test from 'node:test'
import assert from 'node:assert/strict'
import { turnCamera, slideCamera } from '../src/interior/v2/cameraAim.ts'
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
