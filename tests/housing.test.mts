// 하우징 시험판 검사: 방 도구(벽 같이 쓰기), 크기 숫자 읽기, 시간대, 손님 부탁 미션
import test from 'node:test'
import assert from 'node:assert/strict'
import { addFurniture, addOpening, emptyPlan, type Plan } from '../src/interior/Plan.ts'
import { addRoom, parseSize, uncovered, missionSteps, sunOffset, TIMES, TIME_ORDER } from '../src/interior/v2/housing.ts'
import { findRooms } from '../src/interior/v2/cad.ts'

test('방 도구: 네모 하나로 벽 4개, 방 하나', () => {
  const r = addRoom(emptyPlan(), { x: 300, y: 200 }, { x: 0, y: 0 })
  assert.equal(r.added, 4)
  assert.equal(r.plan.walls.length, 4)
  const rooms = findRooms(r.plan)
  assert.equal(rooms.length, 1)
  assert.ok(Math.abs(rooms[0].area - 2.9 * 1.9) < 0.15)
})

test('방 도구: 옆에 붙인 방은 붙은 벽을 같이 쓴다 (겹친 벽을 또 만들지 않음)', () => {
  let p = addRoom(emptyPlan(), { x: 0, y: 0 }, { x: 300, y: 200 }).plan
  const r = addRoom(p, { x: 300, y: 0 }, { x: 500, y: 200 })
  assert.equal(r.added, 3, '오른쪽 방은 새 벽 3개')
  p = r.plan
  assert.equal(findRooms(p).length, 2)
  // 더 긴 방을 붙이면 겹치지 않는 부분만 새로
  const r2 = addRoom(p, { x: 0, y: 200 }, { x: 600, y: 400 })
  // 윗변 0~500은 이미 있음 → 500~600만, 오른쪽·아래·왼쪽 = 4개
  assert.equal(r2.added, 4)
  assert.equal(findRooms(r2.plan).length, 3)
})

test('방 도구: 너무 작은 네모는 안 만든다, 짧은 남은 조각도 버린다', () => {
  assert.equal(addRoom(emptyPlan(), { x: 0, y: 0 }, { x: 10, y: 300 }).added, 0)
  const p = addRoom(emptyPlan(), { x: 0, y: 0 }, { x: 290, y: 200 }).plan
  assert.deepEqual(uncovered(p, { x: 0, y: 0 }, { x: 300, y: 0 }), [], '10cm 조각은 버림')
})

test('크기 숫자: 400x300, 400 300, 400*300', () => {
  assert.deepEqual(parseSize('400x300'), { w: 400, h: 300 })
  assert.deepEqual(parseSize('400 300'), { w: 400, h: 300 })
  assert.deepEqual(parseSize('350.5*280'), { w: 350.5, h: 280 })
  assert.equal(parseSize('400'), null)
  assert.equal(parseSize('5x300'), null)
})

test('시간대: 네 가지, 해는 늘 땅 위, 저녁·밤엔 집 조명', () => {
  assert.deepEqual(TIME_ORDER.map((t) => TIMES[t].label), ['아침', '낮', '저녁', '밤'])
  for (const t of TIME_ORDER) assert.ok(sunOffset(t, 1000).y > 0, t)
  assert.equal(TIMES.day.lamps, false)
  assert.equal(TIMES.night.lamps, true)
  assert.ok(TIMES.night.hemi < TIMES.day.hemi)
})

test('미션: 빈 집에서 시작해 하나씩 채워진다', () => {
  const proj = (plan = emptyPlan()) => plan
  const done = (p: Plan, f = { walked: false, shot: false }) => missionSteps(p, f).filter((s) => s.done).map((s) => s.id)
  assert.deepEqual(done(proj()), [])
  let p = addRoom(emptyPlan(), { x: 0, y: 0 }, { x: 300, y: 300 }).plan
  assert.deepEqual(done(proj(p)), ['room'])
  p = addRoom(p, { x: 300, y: 0 }, { x: 700, y: 300 }).plan
  p = addOpening(p, 'wall5', 0.5, 'door') // wall5 = 둘째 방 첫 벽(윗변)
  p = addOpening(p, 'wall1', 0.5, 'window')
  p = addFurniture(p, 'bed', 150, 150, { w: 100, d: 200, h: 40, color: '#ffffff' })
  p = addFurniture(p, 'sofa', 500, 150, { w: 160, d: 80, h: 80, color: '#888888' })
  assert.deepEqual(done(proj(p)), ['room', 'two', 'door', 'window', 'bed', 'living'])
  assert.equal(missionSteps(proj(p), { walked: true, shot: true }).every((s) => s.done), true)
})
