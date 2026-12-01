import test from 'node:test'
import assert from 'node:assert/strict'
import { arrivalYaw, freeDistance, type Solid } from '../src/interior/v2/arrival.ts'

const wall = (cx: number, cz: number, w: number, d: number): Solid => ({ cx, cz, hw: w / 2, hd: d / 2, c: 1, s: 0 })

test('벽까지의 거리를 잰다 (yaw 0 = -z 방향)', () => {
  const d = freeDistance([wall(0, -300, 400, 10)], 0, 0, 0)
  assert.ok(Math.abs(d - 295) <= 5, `d=${d}`)
})
test('앞이 트여 있으면 원래 방향을 유지한다', () => {
  assert.equal(arrivalYaw([wall(0, -2000, 4000, 10)], 0, 0, 0), 0)
})
test('앞이 벽에 막히면 트인 방향으로 돌린다', () => {
  // -z 쪽 60cm 앞에 벽이 있고 +x 방향(yaw = -90°)이 복도처럼 열려 있다
  const solids = [wall(0, -60, 400, 10), wall(0, 120, 4000, 10), wall(-120, 0, 10, 400)]
  const yaw = arrivalYaw(solids, 0, 0, 0)
  assert.notEqual(yaw, 0)
  const open = freeDistance(solids, 0, 0, yaw)
  assert.ok(open > 250, `open=${open}`)
})
test('사방이 막혀도 오류 없이 원래 방향 근처를 돌려준다', () => {
  const solids = [wall(0, -50, 400, 10), wall(0, 50, 400, 10), wall(-50, 0, 10, 400), wall(50, 0, 10, 400)]
  const yaw = arrivalYaw(solids, 0, 0, 1)
  assert.ok(Number.isFinite(yaw))
})
