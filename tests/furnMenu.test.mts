// 가구 우클릭 메뉴의 바탕: 주변에 맞추기(alignToNeighbors), 좌우 반전(상자·CAD 도면)
import test from 'node:test'
import assert from 'node:assert/strict'
import { alignToNeighbors, isFree } from '../src/interior/v2/placement.ts'
import { furnitureTypeV2 } from '../src/interior/v2/catalog2.ts'
import { furnitureBoxesV2 } from '../src/interior/v2/scene2.ts'
import { cadDocument } from '../src/interior/v2/cad.ts'
import type { Furniture, Plan } from '../src/interior/Plan.ts'

const wall = (id: string, ax: number, ay: number, bx: number, by: number) => ({ id, a: { x: ax, y: ay }, b: { x: bx, y: by }, thickness: 10, height: 250 })
const room = (furniture: Furniture[] = []): Plan => ({ name: 't', floorColor: '#fff', wallColor: '#fff', openings: [], furniture, walls: [wall('w1', 0, 0, 800, 0), wall('w2', 800, 0, 800, 600), wall('w3', 800, 600, 0, 600), wall('w4', 0, 600, 0, 0)] })
const item = (id: string, type: string, x: number, y: number, rot = 0): Furniture => { const t = furnitureTypeV2(type)!; return { id, type, x, y, rot, w: t.w, d: t.d, h: t.h, color: t.color } }

test('주변에 맞추기: 비뚤게 놓인 의자가 옆 탁자의 방향으로 돌고, 줄이 맞는다', () => {
  const table = item('t', 'table', 400, 300, 0)
  const chair = item('c', 'chair', 400 + 3, 300 + table.d / 2 + 40 + 7, 17) // 조금 비뚤고 조금 비껴 있음
  const r = alignToNeighbors(room([table, chair]), chair)
  assert.ok(r, '맞출 수 있음')
  assert.equal(r.to.kind, 'furniture'); assert.equal(r.to.id, 't')
  assert.equal(r.f.rot % 90, 0, `각도 ${r.f.rot}`)
  assert.equal(r.f.x, 400, '탁자 가운데 줄에 맞춤')
  assert.ok(isFree(room([table, r.f]), r.f), '겹치지 않음')
})
test('주변에 맞추기: 나란히 놓인 침대 옆 스툴은 앞·뒷면 줄이 맞고 옆에 붙는다', () => {
  const bed = item('b', 'bed', 300, 200, 0)
  const ns = item('n', 'ottoman', 300 + bed.w / 2 + 30, 200 - bed.d / 2 + 30, 8)
  const r = alignToNeighbors(room([bed, ns]), ns)!
  assert.equal(r.to.id, 'b')
  assert.equal(r.f.rot, 0)
  const back = (f: Furniture) => f.y - f.d / 2
  assert.ok(Math.abs(back(r.f) - back(bed)) <= 1, `뒷면 줄이 침대와 같음 (1cm 안, 위치는 cm 정수) ${back(r.f)} / ${back(bed)}`)
  assert.ok(Math.abs(r.f.x - r.f.w / 2 - (bed.x + bed.w / 2)) <= 1, '침대 옆에 딱 붙음 (1cm 안)')
})
test('주변에 맞추기: 맞출 가구가 없으면 가까운 벽 방향으로만 돌린다', () => {
  const sofa = item('s', 'sofa', 400, 300, 30)
  const r = alignToNeighbors(room([sofa]), sofa)!
  assert.equal(r.to.kind, 'wall')
  assert.equal(r.f.rot % 90, 0)
  assert.equal(r.f.x, 400); assert.equal(r.f.y, 300)
})
test('주변에 맞추기: 이미 맞아 있으면 null (바꿀 것 없음)', () => {
  const bed = item('b', 'bed', 300, 200, 0)
  const ns = item('n', 'ottoman', 300 + bed.w / 2 + 20, 200 - bed.d / 2 + 20, 0)
  const once = alignToNeighbors(room([bed, ns]), ns)!
  assert.equal(alignToNeighbors(room([bed, once.f]), once.f), null)
})
test('주변에 맞추기: 바닥 깔개(러그·타일)는 기준으로 쓰지 않는다', () => {
  const rug = item('r', 'rug', 400, 300, 0)
  const chair = item('c', 'chair', 405, 310, 20)
  const r = alignToNeighbors(room([rug, chair]), chair)
  assert.ok(!r || r.to.kind === 'wall')
})
test('좌우 반전: 상자가 가구 가운데 선을 기준으로 거울처럼 옮겨지고, 크기·높이는 그대로', () => {
  const t = furnitureTypeV2('desk')!
  const f = item('d', 'desk', 200, 100, 90)
  const a = furnitureBoxesV2(f), b = furnitureBoxesV2({ ...f, flip: true } as Furniture)
  assert.equal(a.length, b.length)
  const r = (90 * Math.PI) / 180, u = [Math.cos(r), Math.sin(r)]
  for (let i = 0; i < a.length; i++) {
    const la = (a[i].cx - f.x) * u[0] + (a[i].cz - f.y) * u[1], lb = (b[i].cx - f.x) * u[0] + (b[i].cz - f.y) * u[1]
    assert.ok(Math.abs(la + lb) < 1e-6, `상자 ${i}: ${la} ↔ ${lb}`)
    assert.equal(a[i].w, b[i].w); assert.equal(a[i].cy, b[i].cy)
  }
  assert.ok(t.boxes.some((q) => Math.abs(q.x) > 1), '책상은 좌우가 다른 상자가 있음 (반전 확인용)')
})
test('좌우 반전: CAD 도면의 가구 안쪽 선도 반전된다', () => {
  const f = item('d', 'desk', 200, 100, 0)
  const svg = (ff: Furniture) => cadDocument(room([ff]), { theme: 'print' } as never).svg.match(/data-id="d"[\s\S]*?<\/g>/)?.[0] ?? ''
  const a = svg(f), b = svg({ ...f, flip: true } as Furniture)
  assert.ok(a && b && a !== b, '반전하면 도면이 달라짐')
})

test('좌우 반전해도 똑같아 보이는 가구를 알아본다 (반전 버튼을 흐리게 하는 기준)', async () => {
  const { flipLooksSame } = await import('../src/interior/v2/scene2.ts')
  for (const id of ['bed', 'sofa', 'table', 'chair', 'desk']) assert.equal(flipLooksSame(id), true, `${id}는 양쪽 같음`)
  assert.equal(flipLooksSame('stairs'), false, '계단은 양쪽이 다름')
  assert.equal(flipLooksSame('없는가구'), false)
})
