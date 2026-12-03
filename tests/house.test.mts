import test from 'node:test'
import assert from 'node:assert/strict'
import { isOutside, isExteriorOpening, withoutExteriorDoors, wallsToFloorGap } from '../src/interior/v2/house.ts'
import type { Plan } from '../src/interior/Plan.ts'

// 600×400 집, 가운데 칸막이(x=300). 현관문은 아래 바깥벽(w1), 안쪽 문은 칸막이(w5), 창문은 위 바깥벽(w3)
const wall = (id: string, ax: number, ay: number, bx: number, by: number) => ({ id, a: { x: ax, y: ay }, b: { x: bx, y: by }, thickness: 10, height: 250 })
const plan = (): Plan => ({
  name: 't', floorColor: '#fff', wallColor: '#fff', furniture: [],
  walls: [wall('w1', 0, 400, 600, 400), wall('w2', 600, 400, 600, 0), wall('w3', 600, 0, 0, 0), wall('w4', 0, 0, 0, 400), wall('w5', 300, 0, 300, 400)],
  openings: [
    { id: 'o1', wallId: 'w1', t: 0.25, width: 90, kind: 'door', sill: 0, height: 205 },
    { id: 'o2', wallId: 'w5', t: 0.5, width: 90, kind: 'door', sill: 0, height: 205 },
    { id: 'o3', wallId: 'w3', t: 0.5, width: 120, kind: 'window', sill: 90, height: 120 },
  ],
})

test('집 안·밖 판정', () => {
  const p = plan()
  assert.equal(isOutside(p, { x: 150, y: 200 }), false)
  assert.equal(isOutside(p, { x: 450, y: 200 }), false)
  assert.equal(isOutside(p, { x: 150, y: 500 }), true)
  assert.equal(isOutside(p, { x: -100, y: 200 }), true)
})
test('바깥벽 문·창문과 안쪽 문 구분', () => {
  const p = plan()
  assert.equal(isExteriorOpening(p, p.openings[0]), true)
  assert.equal(isExteriorOpening(p, p.openings[1]), false)
  assert.equal(isExteriorOpening(p, p.openings[2]), true)
})
test('윗층에는 바깥 현관문만 빠지고 창문·안쪽 문은 남는다', () => {
  const q = withoutExteriorDoors(plan())
  assert.deepEqual(q.openings.map((o) => o.id), ['o2', 'o3'])
})
test('층 간격까지 벽을 올린다(원본은 그대로)', () => {
  const p = plan(), q = wallsToFloorGap(p, 260)
  assert.ok(q.walls.every((w) => w.height === 260))
  assert.ok(p.walls.every((w) => w.height === 250))
  assert.equal(wallsToFloorGap(q, 260), q)
})
test('벽이 없으면 어디든 바깥', () => {
  assert.equal(isOutside({ ...plan(), walls: [] }, { x: 0, y: 0 }), true)
})

import { exteriorColor, newProject, toProjectFile, fromAnyFile } from '../src/interior/v2/project.ts'
test('바깥벽색: 기본은 1층 벽 색, 정하면 그 색, 저장·불러오기 유지', () => {
  const p = newProject({ ...plan(), wallColor: '#112233' })
  assert.equal(exteriorColor(p), '#112233')
  const q = { ...p, exteriorColor: '#abcdef' }
  assert.equal(exteriorColor(q), '#abcdef')
  assert.equal(exteriorColor(fromAnyFile(JSON.parse(JSON.stringify(toProjectFile(q)))).project), '#abcdef')
  assert.equal(fromAnyFile(JSON.parse(JSON.stringify(toProjectFile({ ...p, exteriorColor: 'red' })))).project.exteriorColor, undefined)
})
