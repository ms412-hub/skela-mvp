// 기본 가구에 빌려 입히는 Kenney 모델과 가구 모양 3단계(간단·보통·고급) 검사
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { CATALOG_V2, furnitureTypeV2 } from '../src/interior/v2/catalog2.ts'
import { BORROW } from '../src/interior/v2/kenney/borrow.ts'
import { bakedModelMeshes, hasModel, modelGroup, modelPlan, modelsOn, parseDetail, DETAIL_READY } from '../src/interior/v2/app/models.ts'
import { modelFlipSame } from '../src/interior/v2/kenney/modelSymmetry.ts'

const CORE = CATALOG_V2.filter((t) => t.pack === 'core_free')
const mat = (color: string) => new THREE.MeshBasicMaterial({ color })
// 굳힌 모델 메시 전체의 범위 (cm)
function bounds(meshes: THREE.Mesh[]) {
  const b = new THREE.Box3()
  for (const m of meshes) { m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox!) }
  return { min: b.min.clone().multiplyScalar(100), max: b.max.clone().multiplyScalar(100) }
}

test('빌린 모델: 모두 있는 Kenney 모델을 가리키고, 기본 가구에만 붙는다', () => {
  for (const [id, b] of Object.entries(BORROW)) {
    assert.equal(furnitureTypeV2(id)?.pack, 'core_free', id)
    assert.ok(b.pieces.length > 0, id)
    for (const p of b.pieces) assert.ok(furnitureTypeV2(p.k)?.model, `${id} → ${p.k}`)
  }
})

test('빌린 모델: 계단·타일·옷 행거·키큰장 말고는 모두 모델이 있다', () => {
  const without = CORE.filter((t) => !hasModel(t.id)).map((t) => t.id).sort()
  assert.deepEqual(without, ['floortile', 'rack', 'stairs', 'stairsdown', 'tallcab', 'tile'])
  assert.equal(CORE.length - without.length, 26)
})

test('빌린 모델: 가구 상자 안에 들어가고 상자를 거의 채운다 (2cm 안쪽 오차)', () => {
  for (const id of Object.keys(BORROW)) {
    const t = furnitureTypeV2(id)!
    const { min, max } = bounds(bakedModelMeshes({ type: id, w: t.w, h: t.h, d: t.d }, mat)!)
    const tol = 2
    // 바깥으로 안 나온다
    assert.ok(min.x >= -t.w / 2 - tol && max.x <= t.w / 2 + tol, `${id} x ${min.x}..${max.x} / ${t.w}`)
    assert.ok(min.z >= -t.d / 2 - tol && max.z <= t.d / 2 + tol, `${id} z ${min.z}..${max.z} / ${t.d}`)
    assert.ok(min.y >= -tol && max.y <= t.h + tol, `${id} y ${min.y}..${max.y} / ${t.h}`)
    // 너비·높이는 꽉 찬다 (깊이는 거울·TV처럼 얇은 것도 있어서 너비·높이만)
    assert.ok(max.x - min.x >= t.w - tol, `${id} 너비 ${max.x - min.x} / ${t.w}`)
    assert.ok(max.y >= t.h - tol || id === 'rug', `${id} 높이 ${max.y} / ${t.h}`)
  }
})

test('빌린 모델: 크기를 바꾼 가구는 그 크기에 맞고, 좌우 반전하면 x가 뒤집힌다', () => {
  const a = bounds(bakedModelMeshes({ type: 'counter', w: 300, h: 90, d: 60 }, mat)!)
  assert.ok(Math.abs(a.max.x - a.min.x - 300) < 2)
  const n = bounds(bakedModelMeshes({ type: 'tv', w: 180, h: 127, d: 40 }, mat)!)
  const f = bounds(bakedModelMeshes({ type: 'tv', w: 180, h: 127, d: 40, flip: true }, mat)!)
  assert.ok(Math.abs(n.min.x + f.max.x) < 0.01 && Math.abs(n.max.x + f.min.x) < 0.01)
})

test('빌린 모델: 대표 색 면은 가구 색으로, 색이 없으면 기본 가구 색으로 칠한다', () => {
  const colors = (g: THREE.Object3D) => { const s = new Set<string>(); g.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; if (m?.color) s.add(`#${m.color.getHexString()}`) }); return s }
  const sofa = furnitureTypeV2('sofa')!
  assert.ok(colors(modelGroup('sofa', undefined, mat)!).has(sofa.color))
  assert.ok(colors(modelGroup('sofa', '#123456', mat)!).has('#123456'))
  assert.ok(!colors(modelGroup('sofa', '#123456', mat)!).has('#e87b4d'), 'Kenney 주황색은 남지 않는다')
  // 조명은 모델 색 그대로 (tint: false)
  assert.ok(!colors(modelGroup('pendant', '#123456', mat)!).has('#123456'))
  // Kenney 가구는 예전처럼 색을 고를 때만 바꾼다
  assert.ok(colors(modelGroup('k_loungeSofa', undefined, mat)!).has('#e87b4d'))
})

test('빌린 모델: 여러 조각 가구는 좌우 반전 메뉴를 열어 두고, 모델 없는 Kenney 아닌 가구는 상자로 본다', () => {
  assert.equal(modelFlipSame('counter'), false)
  assert.equal(modelFlipSame('stairs'), true)
  assert.equal(modelPlan('stairs'), null)
  assert.equal(modelPlan('k_chair')!.pieces.length, 1)
})

test('가구 모양 단계: 예전 저장값과 맞고, 고급도 고를 수 있다', () => {
  assert.equal(parseDetail('off'), 'simple')
  assert.equal(parseDetail('on'), 'normal')
  assert.equal(parseDetail(null), 'normal')
  assert.equal(parseDetail('simple'), 'simple')
  assert.equal(parseDetail('high'), 'high')
  assert.equal(DETAIL_READY.high, true)
  assert.equal(modelsOn('high'), true)
  assert.equal(modelsOn('simple'), false)
  assert.equal(modelsOn('normal'), true)
})
