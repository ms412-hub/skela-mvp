// 고급 가구 모양: 도형 계산만 확인한다 (화면 없이)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { HQ, hasHq, hqFlipSame, hqParts } from '../src/interior/v2/hq/models.ts'
import { flipLooksSame } from '../src/interior/v2/scene2.ts'
import { CATALOG_V2, furnitureTypeV2 } from '../src/interior/v2/catalog2.ts'
import { parseDetail, modelLevel, dressModels, DETAIL_READY } from '../src/interior/v2/app/models.ts'

const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3
function bounds(parts: { geo: THREE.BufferGeometry }[]) {
  const b = new THREE.Box3()
  for (const p of parts) { p.geo.computeBoundingBox(); b.union(p.geo.boundingBox!) }
  return b
}
const core = CATALOG_V2.filter((t) => t.pack === 'core_free')
// 고급 모양이 없어도 되는 것: 바닥에 까는 판과 계단
const FLAT = new Set(['tile', 'floortile', 'stairs', 'stairsdown'])

test('고급 모양: 기본 가구는 (바닥 판·계단 말고) 모두 있다', () => {
  const missing = core.filter((t) => !FLAT.has(t.id) && !hasHq(t.id)).map((t) => t.id)
  assert.deepEqual(missing, [])
  for (const id of Object.keys(HQ)) assert.ok(furnitureTypeV2(id), `목록에 없는 종류: ${id}`)
})

test('고급 모양: 가구 크기 안에 들어가고, 그 크기를 거의 다 채운다', () => {
  for (const id of Object.keys(HQ)) {
    const t = furnitureTypeV2(id)!
    for (const k of [1, 1.4, 0.75]) {
      const w = t.w * k, d = t.d * (k === 1.4 ? 1.2 : k), h = t.h * (k === 0.75 ? 0.9 : 1)
      const parts = hqParts(id, w, d, h, t.color)!
      assert.ok(parts.length > 0, id)
      const b = bounds(parts), tol = 0.6
      const over = id === 'counter' ? 22 : tol // 조리대는 물꼭지가 상판 위로 올라온다
      assert.ok(b.min.x >= -w / 2 - tol && b.max.x <= w / 2 + tol, `${id} ×${k} 폭: ${b.min.x.toFixed(1)}~${b.max.x.toFixed(1)} (±${w / 2})`)
      assert.ok(b.min.z >= -d / 2 - tol && b.max.z <= d / 2 + tol, `${id} ×${k} 깊이: ${b.min.z.toFixed(1)}~${b.max.z.toFixed(1)} (±${d / 2})`)
      assert.ok(b.min.y >= -tol && b.max.y <= h + over, `${id} ×${k} 높이: ${b.min.y.toFixed(1)}~${b.max.y.toFixed(1)} (${h})`)
      assert.ok(b.max.x - b.min.x >= w * 0.9, `${id} ×${k} 폭을 못 채움: ${(b.max.x - b.min.x).toFixed(1)} / ${w}`)
      assert.ok(b.max.z - b.min.z >= d * (id === 'mirror' ? 0.5 : 0.85), `${id} ×${k} 깊이를 못 채움: ${(b.max.z - b.min.z).toFixed(1)} / ${d}`)
      assert.ok(b.max.y >= h * 0.9, `${id} ×${k} 높이에 못 미침: ${b.max.y.toFixed(1)} / ${h}`) // 천장등·상부장은 위에 달려 있어서 꼭대기만 본다
    }
  }
})

test('고급 모양: 점·법선·무늬 좌표가 모두 멀쩡한 수이고, 삼각형 수가 지나치지 않다', () => {
  let total = 0
  for (const id of Object.keys(HQ)) {
    const t = furnitureTypeV2(id)!
    const parts = hqParts(id, t.w, t.d, t.h, t.color)!
    let n = 0
    for (const p of parts) {
      assert.match(p.mat, /^(wood|fabric|paint|metal|ceramic|glass|mirror|leaf|stone|glow|paper)\|#[0-9a-f]{6}$/, `${id} 재질 이름: ${p.mat}`)
      for (const name of ['position', 'normal', 'uv']) {
        const a = p.geo.getAttribute(name)
        assert.ok(a, `${id} ${p.mat}: ${name} 없음`)
        for (let i = 0; i < a.array.length; i++) if (!Number.isFinite(a.array[i])) assert.fail(`${id} ${p.mat}: ${name}에 이상한 수`)
      }
      assert.ok(p.geo.index, `${id}: 색인 있는 도형`)
      n += tris(p.geo)
    }
    assert.ok(parts.length <= 12, `${id}: 재질 묶음이 너무 많다 (${parts.length})`)
    assert.ok(n < 26000, `${id}: 삼각형 ${n}`)
    total += n
  }
  assert.ok(total < 260000, `모두 합쳐 ${total}`)
})

test('고급 모양: 면이 바깥을 본다 (법선이 가운데에서 바깥쪽)', () => {
  // 돌려 만든 모양(화분·변기·등갓)이 뒤집히면 안이 보이고 겉이 사라진다
  for (const id of ['plant', 'toilet', 'pendant', 'stool', 'bathtub']) {
    const t = furnitureTypeV2(id)!
    for (const p of hqParts(id, t.w, t.d, t.h, t.color)!) {
      const pos = p.geo.getAttribute('position'), ix = p.geo.index!
      let vol = 0
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
      for (let i = 0; i < ix.count; i += 3) { a.fromBufferAttribute(pos, ix.getX(i)); b.fromBufferAttribute(pos, ix.getX(i + 1)); c.fromBufferAttribute(pos, ix.getX(i + 2)); vol += a.dot(b.cross(c)) }
      assert.ok(vol > 0, `${id} ${p.mat}: 부피 ${vol.toFixed(0)}`)
    }
  }
})

test('고급 모양: 가구가 길어지면 늘어나지 않고 칸 수가 늘어난다 · 같은 크기는 한 번만 만든다', () => {
  const n = (id: string, w: number) => { const t = furnitureTypeV2(id)!; return hqParts(id, w, t.d, t.h, t.color)!.reduce((s, p) => s + tris(p.geo), 0) }
  assert.ok(n('sofa', 300) > n('sofa', 200), '소파: 방석이 늘어난다')
  assert.ok(n('wardrobe', 240) > n('wardrobe', 120), '옷장: 문짝이 늘어난다')
  assert.ok(n('counter', 360) > n('counter', 240), '조리대: 문짝이 늘어난다')
  const t = furnitureTypeV2('bed')!
  assert.equal(hqParts('bed', t.w, t.d, t.h, t.color), hqParts('bed', t.w, t.d, t.h, t.color))
  assert.notEqual(hqParts('bed', t.w, t.d, t.h, '#336699'), hqParts('bed', t.w, t.d, t.h, t.color))
  assert.equal(hqParts('nope', 10, 10, 10, '#ffffff'), null)
  assert.equal(hqParts('bed', 0, 10, 10, '#ffffff'), null)
})

test('가구 모양 단계: 고급을 고를 수 있고 저장값을 읽는다', () => {
  assert.equal(DETAIL_READY.high, true)
  assert.equal(parseDetail('high'), 'high')
  assert.equal(parseDetail('simple'), 'simple')
  assert.equal(parseDetail('off'), 'simple')
  assert.equal(parseDetail(null), 'normal')
  assert.equal(parseDetail('이상한값'), 'normal')
  assert.equal(modelLevel('simple'), false)
  assert.equal(modelLevel('normal'), true)
  assert.equal(modelLevel('high'), 'high')
})

test('고급 모양 입히기: 상자는 숨기고 고급 모양을 넣는다. 좌우 반전·고급 모양 없는 가구', () => {
  const mk = (id: string, type: string, extra = {}) => { const t = furnitureTypeV2(type)!; return { id, type, x: 0, y: 0, rotDeg: 0, w: t.w, d: t.d, h: t.h, ...extra } }
  const plan = { walls: [], openings: [], furniture: [mk('a', 'sofa'), mk('b', 'wardrobe', { flip: true }), mk('c', 'stairs'), mk('d', 'bed', { w: 120 })] } as never
  const groups = new Map<string, THREE.Group>()
  for (const id of ['a', 'b', 'c', 'd']) { const g = new THREE.Group(); g.userData.ref = { kind: 'furniture', id }; g.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1))); groups.set(id, g) }
  const out = dressModels(groups, plan, undefined, true)
  assert.ok(out.length > 0)
  const root = (id: string) => groups.get(id)!.children.find((c) => c.userData.modelRoot)
  assert.ok(root('a')!.children.every((m) => m.userData.hq && m.userData.model && (m.userData.ref as { id: string }).id === 'a'))
  assert.equal(groups.get('a')!.children[0].visible, false, '상자는 숨긴다')
  assert.equal(root('a')!.scale.x, 1)
  assert.equal(root('b')!.scale.x, -1, '좌우 반전')
  assert.ok(!root('c') || !root('c')!.children.some((m) => m.userData.hq), '계단은 고급 모양이 없다')
  const bb = new THREE.Box3().setFromObject(root('d')!)
  assert.ok(Math.abs(bb.max.x - bb.min.x - 120) < 1.5, `크기를 바꾼 침대 폭: ${bb.max.x - bb.min.x}`)
  // 보통 단계: 고급 모양을 쓰지 않는다
  const g2 = new Map<string, THREE.Group>(); { const g = new THREE.Group(); g.userData.ref = { kind: 'furniture', id: 'a' }; g2.set('a', g) }
  dressModels(g2, plan, undefined, false)
  let hq = 0; g2.get('a')!.traverse((o) => { if (o.userData.hq) hq++ })
  assert.equal(hq, 0)
})

test('고급 모양 좌우 반전: 양쪽이 다른 가구만 반전할 수 있다', () => {
  const same = (id: string) => { const t = furnitureTypeV2(id)!; return hqFlipSame(id, t.w, t.d, t.h, t.color) }
  for (const id of ['bed', 'sofa', 'dining', 'table', 'ottoman', 'rug', 'mirror', 'toilet']) assert.equal(same(id), true, `${id}: 양쪽이 같다`)
  for (const id of ['desk', 'bookshelf', 'bathtub', 'washer', 'counter', 'rack']) assert.equal(same(id), false, `${id}: 양쪽이 다르다`)
  // 우클릭 메뉴가 쓰는 판단에도 반영된다
  assert.equal(flipLooksSame('desk'), false)
  assert.equal(flipLooksSame('dining'), true)
})
