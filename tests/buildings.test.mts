import test from 'node:test'
import assert from 'node:assert/strict'
import { BUILDING_TEMPLATES } from '../src/interior/v2/projectTemplates.ts'
import { isOutside, isExteriorOpening } from '../src/interior/v2/house.ts'
import { gableDims, sanitizeRoof } from '../src/interior/v2/roof.ts'
import { toProjectFile, fromAnyFile } from '../src/interior/v2/project.ts'
import * as P from '../src/interior/Plan.ts'

for (const t of BUILDING_TEMPLATES) {
  test(`건물 템플릿 ${t.name}: 만들 수 있고 저장·불러오기가 된다`, () => {
    const p = t.build()
    assert.ok(p.floors.length >= 1)
    const back = fromAnyFile(JSON.parse(JSON.stringify(toProjectFile(p)))).project
    assert.equal(back.floors.length, p.floors.length)
    assert.deepEqual(back.roof, p.roof)
  })
}
for (const id of ['house-1', 'house-2']) {
  test(`${id}: 닫힌 집, 바깥 현관문은 1층에만 하나, 가구는 집 안, 박공지붕`, () => {
    const p = BUILDING_TEMPLATES.find((t) => t.id === id)!.build()
    p.floors.forEach((f, i) => {
      const b = P.planBounds(f.plan)
      assert.equal(isOutside(f.plan, { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }), false, `${f.name} 가운데는 집 안`)
      const extDoors = f.plan.openings.filter((o) => o.kind === 'door' && isExteriorOpening(f.plan, o))
      assert.equal(extDoors.length, i === 0 ? 1 : 0, `${f.name} 바깥 문 수`)
      for (const fu of f.plan.furniture) {
        assert.ok(fu.x > b.x0 && fu.x < b.x1 && fu.y > b.y0 && fu.y < b.y1, `${f.name} ${fu.type} 위치`)
        assert.equal(isOutside(f.plan, { x: fu.x, y: fu.y }), false, `${f.name} ${fu.type}는 집 안`)
      }
    })
    assert.equal(p.roof?.kind, 'gable')
    if (p.floors.length > 1) {
      assert.ok(p.floors[0].plan.furniture.some((f) => f.type === 'stairs'), '1층 계단')
      assert.ok(p.floors[1].plan.furniture.some((f) => f.type === 'stairsdown'), '2층 내려가는 계단')
    }
  })
}
test('박공지붕 치수: 긴 쪽을 따라 용마루, 기울기 30°', () => {
  const d = gableDims({ x0: 0, y0: 0, x1: 1200, y1: 900 })
  assert.equal(d.alongX, true)
  assert.equal(d.len, 1280)
  assert.equal(d.half, 490)
  assert.ok(Math.abs(d.rise - 490 * Math.tan(Math.PI / 6)) < 1e-9)
  assert.equal(gableDims({ x0: 0, y0: 0, x1: 500, y1: 900 }).alongX, false)
})
test('지붕 값 정리: 모르는 종류는 버리고 색이 이상하면 기본색', () => {
  assert.equal(sanitizeRoof({ kind: 'dome' }), undefined)
  assert.deepEqual(sanitizeRoof({ kind: 'flat', color: 'red' }), { kind: 'flat', color: '#6b4a3a' })
  assert.deepEqual(sanitizeRoof({ kind: 'gable', color: '#112233' }), { kind: 'gable', color: '#112233' })
})

// 템플릿 기준: 현관으로 들어오면 바로 앞 통로(폭 1m × 깊이 1.5m)에 가구가 없어야 한다
import { TEMPLATES } from '../src/interior/templates.ts'
import { entranceBlockers } from '../src/interior/v2/house.ts'
for (const t of TEMPLATES) {
  test(`방 템플릿 ${t.name}: 현관 앞 통로가 비어 있다`, () => {
    assert.deepEqual(entranceBlockers(t.build()), [])
  })
}
for (const t of BUILDING_TEMPLATES) {
  test(`건물 템플릿 ${t.name}: 1층 현관 앞 통로가 비어 있다`, () => {
    assert.deepEqual(entranceBlockers(t.build().floors[0].plan), [])
  })
}
