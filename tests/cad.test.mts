// CAD 도면 검사: 방 찾기·넓이·이름, 축선, 치수 글자, 도면 표시(치수·글씨·선) 저장·찾기, SVG 만들기
import test from 'node:test'
import assert from 'node:assert/strict'
import { addAnno, addFurniture, addOpening, addWall, emptyPlan, fromPlanFile, removeAnno, toPlanFile, updateAnno, type Plan } from '../src/interior/Plan.ts'
import { TEMPLATES } from '../src/interior/templates.ts'
import {
  findRooms, roomIndexAt, axisLines, axisName, mmText, dimGeom, dimOffsetFor, pointAtLength, hitAnno, cadBody, cadDocument, cadExtent, roomName, levelMarks, wallsBounds,
} from '../src/interior/v2/cad.ts'

function twoRooms(): Plan {
  let p = emptyPlan()
  const pts = [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }, { x: 0, y: 300 }]
  for (let i = 0; i < 4; i++) p = addWall(p, pts[i], pts[(i + 1) % 4])
  return addWall(p, { x: 200, y: 0 }, { x: 200, y: 300 })
}

test('방 찾기: 벽으로 막힌 두 방, 넓이는 벽 안쪽 면 기준', () => {
  const rooms = findRooms(twoRooms())
  assert.equal(rooms.length, 2)
  for (const r of rooms) assert.ok(Math.abs(r.area - 1.9 * 2.9) < 0.15, `넓이 ${r.area}`)
  const xs = rooms.map((r) => r.at.x).sort((a, b) => a - b)
  assert.ok(xs[0] > 5 && xs[0] < 195 && xs[1] > 205 && xs[1] < 395, '이름표가 각 방 안에')
  assert.ok(roomIndexAt(twoRooms(), { x: 100, y: 150 }) >= 0)
  assert.equal(roomIndexAt(twoRooms(), { x: -40, y: 150 }), -1, '바깥')
  assert.equal(roomIndexAt(twoRooms(), { x: 200, y: 150 }), -1, '벽 안')
})

test('방 찾기: 벽이 열려 있으면 방이 아니다, 벽이 없으면 빈 목록', () => {
  let p = emptyPlan()
  p = addWall(p, { x: 0, y: 0 }, { x: 400, y: 0 })
  p = addWall(p, { x: 400, y: 0 }, { x: 400, y: 300 })
  p = addWall(p, { x: 400, y: 300 }, { x: 0, y: 300 })
  assert.equal(findRooms(p).length, 0)
  assert.deepEqual(findRooms(emptyPlan()), [])
  assert.equal(wallsBounds(emptyPlan()), null)
})

test('방 이름: 가구로 짐작하고 같은 이름은 번호', () => {
  assert.equal(roomName(['bed', 'wardrobe']), '침실')
  assert.equal(roomName(['toilet']), '욕실')
  assert.equal(roomName(['sofa', 'counter']), '거실·주방')
  assert.equal(roomName([]), '방')
  let p = twoRooms()
  p = addFurniture(p, 'bed', 100, 150, { w: 100, d: 200, h: 40, color: '#ffffff' })
  p = addFurniture(p, 'bed', 300, 150, { w: 100, d: 200, h: 40, color: '#ffffff' })
  assert.deepEqual(findRooms(p).map((r) => r.name).sort(), ['침실 1', '침실 2'])
})

test('모든 템플릿: 방을 찾고 넓이 합이 바깥 크기보다 작다', () => {
  for (const t of TEMPLATES) {
    const p = t.build()
    const rooms = findRooms(p)
    const b = wallsBounds(p)!
    const total = rooms.reduce((s, r) => s + r.area, 0)
    assert.ok(rooms.length >= 1, `${t.name}: 방 ${rooms.length}`)
    assert.ok(total < ((b.x1 - b.x0) * (b.y1 - b.y0)) / 10000, `${t.name}: 넓이 합 ${total}`)
    for (const r of rooms) assert.ok(roomIndexAt(p, r.at) >= 0, `${t.name}: ${r.name} 이름표가 방 안`)
  }
})

test('축선: 가로·세로 벽 중심선, 가까운 것은 하나로, 이름 1·2·3 / A·B·C', () => {
  const ax = axisLines(twoRooms())
  assert.deepEqual(ax.xs, [0, 200, 400])
  assert.deepEqual(ax.ys, [0, 300])
  assert.equal(axisName('x', 0), '1')
  assert.equal(axisName('y', 2), 'C')
})

test('치수: mm 글자, 띄우는 방향, 세 번째 점으로 띄우기, 숫자로 길이', () => {
  assert.equal(mmText(350), '3,500')
  assert.equal(mmText(1234.56), '12,346')
  const g = dimGeom({ x: 0, y: 0 }, { x: 100, y: 0 }, 50)
  assert.equal(g.A.y, -50, '왼→오른쪽 치수는 +가 위쪽')
  assert.equal(g.len, 100)
  const v = dimGeom({ x: 0, y: 100 }, { x: 0, y: 0 }, 30)
  assert.equal(v.ang, -90, '세로 치수 글자는 아래→위로 읽는다')
  const v2 = dimGeom({ x: 0, y: 0 }, { x: 0, y: 100 }, 30)
  assert.equal(v2.ang, -90)
  assert.equal(dimOffsetFor({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 40, y: -70 }), 70)
  assert.deepEqual(pointAtLength({ x: 0, y: 0 }, { x: 10, y: 0 }, 350), { x: 350, y: 0 })
  assert.deepEqual(pointAtLength({ x: 100, y: 100 }, { x: 100, y: 40 }, 250), { x: 100, y: -150 })
})

test('도면 표시: 넣기·고치기·지우기·저장 파일에 남기·찾기', () => {
  let p = twoRooms()
  p = addAnno(p, { kind: 'dim', a: { x: 0, y: 0 }, b: { x: 200, y: 0 }, off: 40 })
  p = addAnno(p, { kind: 'text', at: { x: 50, y: 100 }, text: '현관', size: 25 })
  p = addAnno(p, { kind: 'line', a: { x: 0, y: 400 }, b: { x: 400, y: 400 } })
  assert.deepEqual(p.annos!.map((a) => a.id), ['anno1', 'anno2', 'anno3'])
  const back = fromPlanFile(JSON.parse(JSON.stringify(toPlanFile(p))))
  assert.deepEqual(back.annos, p.annos, '저장했다 불러와도 그대로')
  assert.equal(hitAnno(p, { x: 100, y: -38 }, 8), 'anno1', '치수선은 띄운 자리에서 찾는다')
  assert.equal(hitAnno(p, { x: 60, y: 102 }, 8), 'anno2')
  assert.equal(hitAnno(p, { x: 300, y: 405 }, 8), 'anno3')
  assert.equal(hitAnno(p, { x: 300, y: 200 }, 8), null)
  p = updateAnno(p, 'anno2', { text: '거실 입구' })
  assert.equal((p.annos![1] as { text: string }).text, '거실 입구')
  p = removeAnno(p, 'anno1')
  assert.deepEqual(p.annos!.map((a) => a.id), ['anno2', 'anno3'])
  // 망가진 표시는 걸러낸다
  const bad = fromPlanFile({ format: 'skela-interior-plan', version: 1, plan: { ...p, annos: [{ id: 'x', kind: 'text', at: { x: 0, y: 0 }, text: '  ', size: 20 }, { id: 'y', kind: 'dim', a: { x: 0 }, b: { x: 1, y: 1 }, off: 1 }, null] } })
  assert.equal(bad.annos, undefined)
})

test('SVG: 벽·문·창문·가구·치수·축 번호·방 이름·제목이 들어가고 테두리가 전부 감싼다', () => {
  let p = twoRooms()
  p = addOpening(p, 'wall5', 0.5, 'door')
  p = addOpening(p, 'wall1', 0.25, 'window')
  p = addFurniture(p, 'sofa', 300, 200, { w: 160, d: 80, h: 80, color: '#888888' })
  p = addAnno(p, { kind: 'text', at: { x: 30, y: 60 }, text: '메모 & <특기>', size: 20 })
  const body = cadBody(p, { theme: 'dark', title: '1F 평면도' })
  for (const s of ['url(#cad-hatch-dark)', 'A90', '거실', '1F 평면도', '4,000', '2,000', '메모 &amp; &lt;특기&gt;', 'stroke-dasharray="18 5 3 5"']) assert.ok(body.includes(s), s)
  assert.equal((body.match(/<circle/g) ?? []).length, (3 + 2) * 2 + 1, '축 번호 동그라미(양쪽) + 방위')
  const doc = cadDocument(p, { theme: 'print', title: '1F 평면도' }, 0.5)
  assert.ok(doc.svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'))
  assert.ok(doc.svg.includes('fill="#ffffff"'), '인쇄용은 흰 바탕')
  const e = cadExtent(p, { title: true })
  assert.ok(e.x0 < -200 && e.y0 < -200 && e.x1 > 600 && e.y1 > 500)
  assert.equal(doc.width, Math.round((e.x1 - e.x0) * 0.5))
  const only = cadBody(p, { theme: 'print', annosOnly: true })
  assert.ok(only.includes('메모') && !only.includes('cad-hatch'), '표시만')
})

test('입면도 높이 표시: 땅, 층 바닥, 맨 위', () => {
  assert.deepEqual(levelMarks(2, 260, 640).map((l) => l.label), ['1FL ±0', '2FL +2,600', '최고 +6,400'])
})
