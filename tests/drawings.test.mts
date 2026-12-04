// 도면 계산 검사: 전개도 방 찾기·배치, 사방 입면도·조감도 카메라, 단면 판, 밑그림
import test from 'node:test'
import assert from 'node:assert/strict'
import { addWall, emptyPlan, planBounds, type Plan } from '../src/interior/Plan.ts'
import { TEMPLATES } from '../src/interior/templates.ts'
import {
  roomRectAt, wallElevationView, roomFloorView, unfoldLayout, foldAngle, elevationView, aerialView, sectionPlane, keeps,
  underlayRect, calibrateUnderlay, WALL_SIDES, SIDES,
} from '../src/interior/v2/drawings.ts'

// 400×300 집을 x=200 벽으로 두 방으로 나눈다 (벽 두께 10)
function twoRooms(): Plan {
  let p = emptyPlan()
  const pts = [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }, { x: 0, y: 300 }]
  for (let i = 0; i < 4; i++) p = addWall(p, pts[i], pts[(i + 1) % 4])
  return addWall(p, { x: 200, y: 0 }, { x: 200, y: 300 })
}

test('전개도 방 찾기: 클릭한 방의 벽 안쪽 면 네모와 네 벽', () => {
  const p = twoRooms()
  const a = roomRectAt(p, { x: 100, y: 150 })!
  assert.deepEqual([a.x0, a.y0, a.x1, a.y1], [5, 5, 195, 295])
  assert.equal(a.height, p.walls[0].height)
  assert.equal(new Set(Object.values(a.walls)).size, 4)
  const b = roomRectAt(p, { x: 300, y: 40 })!
  assert.deepEqual([b.x0, b.x1], [205, 395])
  assert.equal(a.walls.right, b.walls.left) // 가운데 벽을 두 방이 나눠 쓴다
})

test('전개도 방 찾기: 집 밖·벽 없음·벽 두께 안은 null', () => {
  assert.equal(roomRectAt(twoRooms(), { x: 198, y: 150 }), null)
  assert.equal(roomRectAt(twoRooms(), { x: -50, y: 150 }), null)
  assert.equal(roomRectAt(emptyPlan(), { x: 0, y: 0 }), null)
})

test('전개도 방 찾기: 템플릿의 모든 방 가운데에서 방이 잡히고 방 안에 클릭점이 있다', () => {
  for (const t of TEMPLATES) {
    const p = t.build()
    const b = planBounds(p)
    let found = 0
    for (let x = b.x0 + 30; x < b.x1; x += 60) for (let y = b.y0 + 30; y < b.y1; y += 60) {
      const r = roomRectAt(p, { x, y })
      if (!r) continue
      found++
      assert.ok(r.x0 <= x && x <= r.x1 && r.y0 <= y && y <= r.y1, `${t.id} (${x},${y})`)
      assert.ok(r.x1 - r.x0 >= 40 && r.y1 - r.y0 >= 40)
    }
    assert.ok(found > 0, t.id)
  }
})

test('방 벽 입면 카메라: 맞은편 벽 안쪽에서 그 벽을 보고, 그 벽 두께까지만 찍는다', () => {
  const r = roomRectAt(twoRooms(), { x: 100, y: 150 })!
  const top = wallElevationView(r, 'top')
  assert.deepEqual(top.pos, [100, r.height / 2, 295])
  assert.ok(top.target[2] < top.pos[2]) // -Z(평면도 위쪽)를 본다
  assert.equal(top.width, 190)
  assert.equal(top.far, 290 + 10 + 1)
  const right = wallElevationView(r, 'right')
  assert.equal(right.pos[0], 5); assert.ok(right.target[0] > 5); assert.equal(right.width, 290)
  const left = wallElevationView(r, 'left')
  assert.equal(left.pos[0], 195); assert.ok(left.target[0] < 195)
  const fl = roomFloorView(r)
  assert.deepEqual([fl.width, fl.height], [190, 290])
  assert.deepEqual(fl.up, [0, 0, -1])
})

test('전개도 배치: 바닥 가운데, 네 벽이 바닥 가장자리에 붙고 서로 겹치지 않는다', () => {
  const w = 300, d = 200, H = 250
  const L = unfoldLayout(w, d, H)
  assert.deepEqual([L.width, L.height], [800, 700])
  assert.equal(L.top.y + L.top.h, L.floor.y) // 위쪽 벽 바닥 선 = 바닥 위 가장자리
  assert.equal(L.bottom.y, L.floor.y + L.floor.h)
  assert.equal(L.right.x, L.floor.x + L.floor.w)
  assert.equal(L.left.x + L.left.w, L.floor.x)
  // 돌린 뒤 크기: 위·아래는 가로 w, 좌우는 세로 d
  assert.deepEqual([L.top.w, L.bottom.w, L.right.h, L.left.h], [w, w, d, d])
  const rects = [L.floor, ...WALL_SIDES.map((s) => L[s])]
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j]
    const ov = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0
    assert.ok(!ov, `${i}-${j}`)
  }
  assert.equal(foldAngle(0), Math.PI / 2)
  assert.equal(foldAngle(1), 0)
  assert.equal(foldAngle(5), 0)
})

test('사방 입면도: 네 면이 건물 쪽을 보고, 건물 폭·높이가 여백 안에 들어간다', () => {
  const b = { x0: 0, y0: 0, x1: 1200, y1: 900 }, top = 700
  for (const s of SIDES) {
    const v = elevationView(s, b, top)
    const dir = [v.target[0] - v.pos[0], v.target[2] - v.pos[2]]
    const toC = [600 - v.pos[0], 450 - v.pos[2]]
    assert.ok(dir[0] * toC[0] + dir[1] * toC[1] > 0, s) // 건물 가운데 쪽을 본다
    const span = s === 'front' || s === 'back' ? 1200 : 900
    assert.ok(v.width > span && v.height > top, s)
    const dist = Math.hypot(...toC)
    assert.ok(v.far > dist + Math.max(1200, 900) / 2, s) // 건물 뒤쪽 끝까지 찍힌다
  }
  assert.ok(elevationView('front', b, top).pos[2] > 900)
  assert.ok(elevationView('left', b, top).pos[0] < 0)
})

test('조감도: 건물 앞 왼쪽 위에서, 건물을 감싸는 공이 시야에 들어오는 거리', () => {
  const b = { x0: 0, y0: 0, x1: 1000, y1: 800 }, top = 600
  const v = aerialView(b, top, 16 / 9)
  assert.ok(v.pos[0] < 500 && v.pos[2] > 400 && v.pos[1] > top)
  const r = 0.5 * Math.hypot(1000, 800, 600)
  const d = Math.hypot(v.pos[0] - v.target[0], v.pos[1] - v.target[1], v.pos[2] - v.target[2])
  assert.ok(d > r / Math.sin((35 * Math.PI) / 360))
})

test('단면 판: 가로는 위를, 세로는 앞쪽·오른쪽을 걷어내고, 반대로 하면 남는 쪽이 바뀐다', () => {
  const b = { x0: 0, y0: 0, x1: 400, y1: 300 }, top = 250
  assert.equal(sectionPlane({ mode: 'off', t: 0.5, flip: false }, b, top), null)
  const h = sectionPlane({ mode: 'h', t: 0.5, flip: false }, b, top)!
  assert.equal(h.at, 125)
  assert.ok(keeps(h, [10, 50, 10]) && !keeps(h, [10, 200, 10]))
  const hf = sectionPlane({ mode: 'h', t: 0.5, flip: true }, b, top)!
  assert.ok(!keeps(hf, [10, 50, 10]) && keeps(hf, [10, 200, 10]))
  const z = sectionPlane({ mode: 'z', t: 0.25, flip: false }, b, top)!
  assert.equal(z.at, 75)
  assert.ok(keeps(z, [0, 0, 10]) && !keeps(z, [0, 0, 200])) // 앞(+y)이 걷힌다
  const x = sectionPlane({ mode: 'x', t: 1, flip: false }, b, top)!
  assert.equal(x.at, 400)
  assert.ok(keeps(x, [399, 0, 0]))
  for (const q of [h, z, x]) assert.equal(q.quad.length, 4)
  // 테두리 네 점은 모두 자른 면 위에 있다
  for (const q of [h, z, x]) for (const p of q.quad) assert.ok(Math.abs(q.normal[0] * p[0] + q.normal[1] * p[1] + q.normal[2] * p[2] + q.constant) < 1e-9)
})

test('밑그림: 자리·크기, 두 점 길이로 크기 맞추기 (첫 점은 제자리)', () => {
  const u = { x: 0, y: 0, w: 1000, aspect: 2, opacity: 0.5, show: true }
  assert.deepEqual(underlayRect(u), { x0: -500, y0: -250, x1: 500, y1: 250 })
  const a = { x: -400, y: 0 }, b2 = { x: 100, y: 0 } // 지금 500cm로 보이는 길이가 실제 1000cm
  const c = calibrateUnderlay(u, a, b2, 1000)
  assert.equal(c.w, 2000)
  // a는 사진 위 같은 자리: 사진 왼쪽 끝에서 a까지 비율이 그대로
  const r0 = underlayRect(u), r1 = underlayRect(c)
  assert.equal((a.x - r0.x0) / (r0.x1 - r0.x0), (a.x - r1.x0) / (r1.x1 - r1.x0))
  assert.deepEqual(calibrateUnderlay(u, a, a, 100), u)
  assert.deepEqual(calibrateUnderlay(u, a, b2, 0), u)
})
