import test from 'node:test'
import assert from 'node:assert/strict'
import { blockers, findFreeSpot, isFree, rectsOverlap, snapToWall, verticalRange } from '../src/interior/v2/placement.ts'
import { furnitureTypeV2 } from '../src/interior/v2/catalog2.ts'
import type { Furniture, Plan } from '../src/interior/Plan.ts'

const wall = (id: string, ax: number, ay: number, bx: number, by: number) => ({ id, a: { x: ax, y: ay }, b: { x: bx, y: by }, thickness: 10, height: 250 })
// 600 × 400 방: w1 위, w2 오른쪽, w3 아래, w4 왼쪽
const room = (furniture: Furniture[] = []): Plan => ({ name: 't', floorColor: '#fff', wallColor: '#fff', openings: [], furniture, walls: [wall('w1', 0, 0, 600, 0), wall('w2', 600, 0, 600, 400), wall('w3', 600, 400, 0, 400), wall('w4', 0, 400, 0, 0)] })
const item = (id: string, type: string, x: number, y: number, rot = 0): Furniture => { const t = furnitureTypeV2(type)!; return { id, type, x, y, rot, w: t.w, d: t.d, h: t.h, color: t.color } }

test('직사각형 겹침: 맞닿은 것은 겹침이 아니고, 돌아간 것도 판정한다', () => {
  const a = { cx: 0, cy: 0, hw: 50, hd: 50, rot: 0 }
  assert.equal(rectsOverlap(a, { cx: 100, cy: 0, hw: 50, hd: 50, rot: 0 }), false) // 딱 맞닿음
  assert.equal(rectsOverlap(a, { cx: 90, cy: 0, hw: 50, hd: 50, rot: 0 }), true)
  assert.equal(rectsOverlap(a, { cx: 115, cy: 0, hw: 50, hd: 50, rot: 45 }), true) // 45° 돌면 모서리가 닿는다
  assert.equal(rectsOverlap(a, { cx: 125, cy: 0, hw: 50, hd: 50, rot: 45 }), false)
})
test('벽에 붙기: 위쪽 벽 가까이의 소파는 뒷면이 벽에 붙고 앞이 방 안을 본다', () => {
  const s = snapToWall(room(), item('s', 'sofa', 300, 70, 90)) // 소파 깊이 90 → 벽 안쪽 면(5)에서 45 떨어진 y=50이 딱 붙는 자리
  assert.equal(s.y, 50)
  assert.equal(s.rot, 0) // rot 0 = 앞이 아래(+y)
  assert.equal(s.x, 300)
})
test('벽에 붙기: 벽마다 방향이 맞춰진다 (오른쪽 벽 90°, 아래 벽 180°, 왼쪽 벽 270°)', () => {
  assert.equal(snapToWall(room(), item('a', 'wardrobe', 560, 200)).rot, 90)
  assert.equal(snapToWall(room(), item('a', 'wardrobe', 300, 360)).rot, 180)
  assert.equal(snapToWall(room(), item('a', 'wardrobe', 40, 200)).rot, 270)
})
test('벽에 붙기: 모서리에서는 옆면도 옆 벽에 붙는다', () => {
  const t = furnitureTypeV2('wardrobe')! // 120 × 55
  const s = snapToWall(room(), item('a', 'wardrobe', 80, 40))
  assert.equal(s.y, Math.round(5 + t.d / 2)) // 뒷면이 위 벽에
  assert.equal(s.x, 5 + t.w / 2) // 옆면이 왼쪽 벽에
})
test('벽에서 멀면 붙지 않고, 벽에 붙이지 않는 가구(탁자)는 그대로', () => {
  const far = item('s', 'sofa', 300, 200, 30)
  assert.deepEqual(snapToWall(room(), far), far)
  const tb = item('t', 'table', 300, 30)
  assert.deepEqual(snapToWall(room(), tb), tb)
})
test('겹침: 가구끼리, 가구와 벽', () => {
  const sofa = item('s', 'sofa', 300, 50)
  const p = room([sofa])
  assert.deepEqual(blockers(p, item('b', 'bed', 300, 110)).furniture, ['s'])
  assert.equal(isFree(p, item('b', 'bed', 300, 290)), true)
  assert.deepEqual(blockers(p, item('b', 'bed', 590, 200)).walls, ['w2'])
  assert.equal(isFree(room(), snapToWall(room(), item('s', 'sofa', 300, 70))), true) // 벽에 붙은 것은 벽과 겹침이 아니다
})
test('겹쳐도 되는 것: 러그 위 가구, 탁자 위 조명, 조리대 위 상부장, 식탁 밑 의자', () => {
  const p = room([item('r', 'rug', 300, 200), item('d', 'dining', 300, 200), item('c', 'counter', 150, 35)])
  assert.equal(isFree(p, item('x', 'rug', 320, 210)), true)
  assert.equal(isFree(p, item('l', 'pendant', 300, 200)), true)
  assert.equal(isFree(p, item('u', 'upper', 150, 22)), true)
  assert.equal(isFree(p, item('ch', 'chair', 300, 235)), true)
  assert.equal(isFree(p, item('s', 'sofa', 300, 200)), false) // 소파는 식탁과 겹칠 수 없다
  assert.ok(verticalRange(item('l', 'pendant', 0, 0))[0] > 100)
})
test('빈 자리 찾기: 자리가 차 있으면 가까운 빈 곳, 집 안에서만', () => {
  const p = room([item('d', 'dining', 300, 200)])
  const spot = findFreeSpot(p, item('n', 'bed', 300, 200))!
  assert.ok(spot)
  assert.equal(isFree(p, { ...item('n', 'bed', 0, 0), ...spot }), true)
  assert.ok(spot.x > 0 && spot.x < 600 && spot.y > 0 && spot.y < 400)
  assert.deepEqual(findFreeSpot(room(), item('n', 'chair', 300, 200)), { x: 300, y: 200 })
})

// 템플릿 기준: 처음 놓인 가구가 다른 가구·벽과 겹치지 않는다
import { TEMPLATES } from '../src/interior/templates.ts'
import { BUILDING_TEMPLATES } from '../src/interior/v2/projectTemplates.ts'
for (const t of TEMPLATES) test(`방 템플릿 ${t.name}: 가구가 서로·벽과 겹치지 않는다`, () => {
  const p = t.build()
  for (const f of p.furniture) assert.deepEqual(blockers(p, f), { furniture: [], walls: [] }, `${f.type}(${f.x},${f.y})`)
})
for (const t of BUILDING_TEMPLATES) test(`건물 템플릿 ${t.name}: 가구가 서로·벽과 겹치지 않는다`, () => {
  for (const fl of t.build().floors) for (const f of fl.plan.furniture) assert.deepEqual(blockers(fl.plan, f), { furniture: [], walls: [] }, `${fl.name} ${f.type}(${f.x},${f.y})`)
})

import { furnitureBlocks, walkSolids } from '../src/interior/v2/placement.ts'
test('걷기: 가구는 몸으로 막힌다. 러그·계단·매달린 조명은 지나간다', () => {
  const p = room([item('s', 'sofa', 300, 200), item('r', 'rug', 100, 300), item('l', 'pendant', 500, 300), item('st', 'stairs', 500, 150)])
  const solids = walkSolids(p)
  assert.deepEqual(solids.map((s) => s.id), ['s'])
  assert.equal(furnitureBlocks(solids, 300, 300, 300, 230), true) // 소파 안으로는 못 들어간다
  assert.equal(furnitureBlocks(solids, 100, 350, 100, 300), false) // 러그 위는 걷는다
  assert.equal(furnitureBlocks(solids, 300, 200, 300, 215), false) // 이미 안에 끼어 있으면 움직일 수 있다
  assert.equal(furnitureBlocks(solids, 300, 200, 300, 400), false) // 밖으로 나오는 것도 된다
})
