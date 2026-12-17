// Kenney Furniture Kit(CC0) 가구 99종 검사: 모델 데이터, 크기·상자, 놓기 규칙, 찾기, 출처
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { CATALOG_V2, furnitureTypeV2, matchType, ROOM_NAME, type FurnitureTypeV2 } from '../src/interior/v2/catalog2.ts'
import { KENNEY_ITEMS } from '../src/interior/v2/kenney/kenneyData.ts'
import { FLOOR_ITEMS, WALL_ITEMS, blockers, isFree, verticalRange } from '../src/interior/v2/placement.ts'
import { buildBoxesV2 } from '../src/interior/v2/scene2.ts'
import { addFurniture, emptyPlan, type Plan } from '../src/interior/Plan.ts'
import { addRoom } from '../src/interior/v2/housing.ts'

const KN = CATALOG_V2.filter((t) => t.pack === 'kenney')
const bytes = (b64: string) => new Uint8Array(Buffer.from(b64, 'base64'))
function decode(t: FurnitureTypeV2) {
  const pb = bytes(t.model!.pos), pos = new Int16Array(pb.buffer, pb.byteOffset, pb.byteLength / 2)
  const parts = t.model!.parts.map((p) => { const ib = bytes(p.idx); return { color: p.color, idx: new Uint16Array(ib.buffer, ib.byteOffset, ib.byteLength / 2) } })
  return { pos, parts }
}
const put = (plan: Plan, type: string, x: number, y: number) => { const t = furnitureTypeV2(type)!; const next = addFurniture(plan, type, x, y, t); return { plan: next, f: next.furniture[next.furniture.length - 1] } }
const room = () => addRoom(emptyPlan(), { x: 0, y: 0 }, { x: 800, y: 600 }).plan

test('Kenney: 99종, id가 겹치지 않고 모두 k_ 로 시작, 한글 이름·분류·공간·찾기 말이 있다', () => {
  assert.equal(KN.length, 99)
  assert.equal(new Set(CATALOG_V2.map((t) => t.id)).size, CATALOG_V2.length)
  for (const t of KN) {
    assert.ok(t.id.startsWith('k_'), t.id)
    assert.match(t.name, /[가-힣]/, t.id)
    assert.ok(t.rooms.length && t.rooms.every((r) => r in ROOM_NAME), t.id)
    assert.ok((t.tags ?? '').length > 3 && t.model && t.src, t.id)
  }
  // 벽·바닥 조각(벽·문은 아르키 빌드 도구로 만든다)과 겹치는 이름은 가져오지 않았다
  assert.ok(!KN.some((t) => /^(wall|floor|doorway|paneling)/.test(t.src!)))
})

test('Kenney 모델: 점·면 번호가 올바르고, 삼각형 수가 적어 가볍다 (하나 1000개, 모두 25000개 이하)', () => {
  let total = 0
  for (const t of KN) {
    const { pos, parts } = decode(t)
    assert.equal(pos.length % 3, 0, t.id)
    const nv = pos.length / 3
    let tris = 0
    for (const p of parts) {
      assert.equal(p.idx.length % 3, 0, t.id)
      assert.match(p.color, /^#[0-9a-f]{6}$/)
      for (const i of p.idx) assert.ok(i < nv, `${t.id} 번호 ${i} ≥ 점 ${nv}`)
      tris += p.idx.length / 3
    }
    assert.equal(tris, t.model!.tris, t.id)
    assert.ok(tris > 0 && tris <= 1000, `${t.id} ${tris}`)
    total += tris
  }
  assert.ok(total <= 25000, String(total))
})

test('Kenney 모델: 모양이 가구 크기(w·d·h) 상자 안에 꼭 맞게 들어간다 (가운데 정렬, 1cm 안)', () => {
  for (const t of KN) {
    const { pos } = decode(t)
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pos[i + k] / 10); mx[k] = Math.max(mx[k], pos[i + k] / 10) }
    assert.ok(Math.abs(mx[0] - mn[0] - t.w) <= 1 && Math.abs(mx[2] - mn[2] - t.d) <= 1, `${t.id} 폭·깊이`)
    assert.ok(Math.abs(mx[0] + mn[0]) <= 1 && Math.abs(mx[2] + mn[2]) <= 1, `${t.id} 가운데`)
    assert.ok(mn[1] >= -0.1 && Math.abs(mx[1] - t.h) <= 1, `${t.id} 높이 ${mn[1]}..${mx[1]} / ${t.h}`)
  }
})

test('Kenney 상자(충돌·도면·내보내기용): 40개 이하, 크기가 있고 가구 크기 안, 전체를 대부분 덮는다', () => {
  for (const t of KN) {
    assert.ok(t.boxes.length >= 1 && t.boxes.length <= 40, t.id)
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
    for (const b of t.boxes) {
      assert.ok(b.w > 0 && b.d > 0 && b.h > 0, t.id)
      assert.ok(Math.abs(b.x) + b.w / 2 <= t.w / 2 + 1 && Math.abs(b.z) + b.d / 2 <= t.d / 2 + 1 && b.y >= -0.1 && b.y + b.h <= t.h + 1, `${t.id} 상자가 밖으로`)
      mn[0] = Math.min(mn[0], b.x - b.w / 2); mx[0] = Math.max(mx[0], b.x + b.w / 2)
      mn[1] = Math.min(mn[1], b.y); mx[1] = Math.max(mx[1], b.y + b.h)
      mn[2] = Math.min(mn[2], b.z - b.d / 2); mx[2] = Math.max(mx[2], b.z + b.d / 2)
    }
    // 상자들이 차지하는 범위가 가구 크기의 85% 이상 (평면에서 가구 모양이 비지 않게)
    assert.ok((mx[0] - mn[0]) >= t.w * 0.85 && (mx[2] - mn[2]) >= t.d * 0.85, `${t.id} 상자 범위가 좁다`)
  }
})

test('Kenney 앞면: 의자 등받이·침대 머리판은 뒤(-z)에 있다 (아르키 빌드는 앞이 +z)', () => {
  for (const id of ['k_chair', 'k_bedDouble', 'k_loungeSofa']) {
    const t = furnitureTypeV2(id)!, { pos } = decode(t)
    let zs = 0, n = 0
    for (let i = 0; i < pos.length; i += 3) if (pos[i + 1] / 10 > t.h * 0.85) { zs += pos[i + 2] / 10; n++ }
    assert.ok(n > 0 && zs / n < 0, `${id} 높은 부분 z 평균 ${zs / n}`)
  }
})

test('Kenney 띄우기: 책상 위·조리대 위·벽걸이·천장 가구는 바닥에서 떠 있다', () => {
  const lift = (id: string) => verticalRange({ id: 'x', type: id, x: 0, y: 0, rot: 0, w: 1, d: 1, h: furnitureTypeV2(id)!.h, color: '' })
  assert.ok(Math.abs(lift('k_laptop')[0] - 74) < 1.5)
  assert.ok(Math.abs(lift('k_kitchenMicrowave')[0] - 90) < 1.5)
  assert.ok(lift('k_kitchenCabinetUpper')[0] >= 149)
  assert.equal(Math.round(lift('k_lampSquareCeiling')[1]), 250)
  assert.ok(lift('k_ceilingFan')[0] > 200)
  assert.ok(lift('k_bedDouble')[0] < 1)
  // 높이를 맞춘 것: 책상·식탁 74cm, 주방 하부장 90cm
  assert.equal(furnitureTypeV2('k_desk')!.h, 74)
  assert.equal(furnitureTypeV2('k_table')!.h, 74)
  assert.equal(furnitureTypeV2('k_kitchenCabinet')!.h, 90)
})

test('Kenney 놓기 규칙: 벽에 붙는 것·바닥 깔개·의자는 탁자 밑, 노트북은 책상 위, 상부장은 조리대 위에 겹쳐도 된다', () => {
  for (const id of ['k_bedDouble', 'k_kitchenFridge', 'k_bookcaseOpen', 'k_toilet', 'k_kitchenCabinetUpper']) assert.ok(WALL_ITEMS.has(id), id)
  for (const id of ['k_rugRound', 'k_rugRectangle']) assert.ok(FLOOR_ITEMS.has(id), id)
  let p = room()
  ;({ plan: p } = put(p, 'k_table', 300, 300))
  const chair = put(p, 'k_chair', 300, 300)
  assert.deepEqual(blockers(chair.plan, chair.f).furniture, [], '의자는 식탁 밑으로')
  let q = room()
  ;({ plan: q } = put(q, 'k_desk', 300, 300))
  const lap = put(q, 'k_laptop', 300, 300)
  assert.ok(isFree(lap.plan, lap.f), '노트북은 책상 위')
  const sofa = put(q, 'k_loungeSofa', 300, 300)
  assert.ok(!isFree(sofa.plan, sofa.f), '소파는 책상과 겹친다')
  let r = room()
  ;({ plan: r } = put(r, 'k_kitchenCabinet', 300, 300))
  const up = put(r, 'k_kitchenCabinetUpper', 300, 300)
  assert.ok(isFree(up.plan, up.f), '상부장은 하부장 위')
  const rug = put(r, 'k_rugRound', 300, 300)
  assert.ok(isFree(rug.plan, rug.f), '러그는 무엇과도 겹쳐도 된다')
})

test('Kenney 가구도 장면 상자 목록(도면·내보내기)에 들어간다', () => {
  const { plan } = put(room(), 'k_bedDouble', 300, 300)
  const boxes = buildBoxesV2(plan).filter((b) => b.kind === 'furniture')
  assert.equal(boxes.length, furnitureTypeV2('k_bedDouble')!.boxes.length)
})

test('찾기: 이름·영어·공간·찾기 말, 여러 낱말은 모두 맞아야 한다', () => {
  const ids = (q: string) => CATALOG_V2.filter((t) => matchType(t, q)).map((t) => t.id)
  assert.ok(ids('sofa').includes('sofa') && ids('sofa').includes('k_loungeSofa'))
  assert.ok(ids('SOFA').includes('k_loungeSofa'), '대소문자 무시')
  const kc = ids('주방 의자')
  assert.ok(kc.includes('k_chair') && kc.includes('chair') && !kc.includes('k_bedDouble'))
  assert.ok(ids('냉장고').length >= 4)
  assert.deepEqual(ids('없는가구이름'), [])
  // 분류·공간 이름은 통째로만: "장"이 "장식" 분류에 걸리지 않는다, "조명"·"주방"은 된다
  assert.ok(!ids('장').includes('k_rugRound') && ids('장').includes('wardrobe'))
  assert.ok(ids('조명').includes('k_lampRoundFloor') && ids('주방').includes('k_kitchenSink'))
  assert.ok(ids('욕실').every((id) => furnitureTypeV2(id)!.rooms.includes('bath') || (furnitureTypeV2(id)!.tags ?? '').includes('욕실') || furnitureTypeV2(id)!.name.includes('욕실')))
})

test('출처: 자동 생성 파일·가져오기 도구·출처 문서·Kenney 라이선스 원문이 있다', () => {
  assert.equal(KENNEY_ITEMS.length, 99)
  assert.match(fs.readFileSync('src/interior/v2/kenney/kenneyData.ts', 'utf8').slice(0, 400), /CC0/)
  assert.ok(fs.existsSync('tools/kenney-import.mjs'))
  const credits = fs.readFileSync('docs/CREDITS.md', 'utf8')
  assert.match(credits, /Kenney/); assert.match(credits, /CC0/)
  assert.match(fs.readFileSync('src/interior/v2/kenney/LICENSE-Kenney.txt', 'utf8'), /Creative Commons Zero, CC0/)
})

test('3D 파일용 모델: m 단위로 굳힌 모양이 가구 크기(바꾼 크기 포함)와 맞고, 대표 색만 바뀐다', async () => {
  const THREE = await import('three')
  const { bakedModelMeshes } = await import('../src/interior/v2/app/models.ts')
  const t = furnitureTypeV2('k_bedDouble')!
  const mat = (c: string) => Object.assign(new THREE.MeshBasicMaterial(), { name: c })
  for (const f of [{ type: t.id, w: t.w, h: t.h, d: t.d }, { type: t.id, w: t.w * 1.5, h: t.h * 0.8, d: t.d, color: '#123456' }]) {
    const ms = bakedModelMeshes(f, mat)!
    assert.equal(ms.length, t.model!.parts.length)
    const bb = new THREE.Box3(); for (const m of ms) bb.union(new THREE.Box3().setFromObject(m))
    const s = bb.getSize(new THREE.Vector3())
    assert.ok(Math.abs(s.x - f.w / 100) < 0.011 && Math.abs(s.y - f.h / 100) < 0.011 && Math.abs(s.z - f.d / 100) < 0.011, `${s.toArray()} vs ${f.w},${f.h},${f.d}`)
    assert.ok(Math.abs(bb.min.y) < 0.011, '바닥이 0')
    const names = ms.map((m) => (m.material as THREE.Material).name)
    if (f.color) assert.ok(names.includes('#123456') && !names.includes(t.color), '대표 색이 바뀜')
    else assert.ok(names.includes(t.color))
    for (const m of ms) assert.ok(m.geometry.getAttribute('normal'), '법선 있음')
  }
  assert.equal(bakedModelMeshes({ type: 'stairs', w: 100, h: 50, d: 200 }, mat), null, '맞는 모델이 없는 기본 가구(계단)는 모델 없음')
})

test('좌우 반전 모델(3D 파일): 모양이 x로 거울처럼 바뀌고, 면 방향(법선)도 거울과 같다', async () => {
  const THREE = await import('three')
  const { bakedModelMeshes } = await import('../src/interior/v2/app/models.ts')
  const t = furnitureTypeV2('k_deskCorner')!
  const mat = (c: string) => Object.assign(new THREE.MeshBasicMaterial(), { name: c })
  const a = bakedModelMeshes({ type: t.id, w: t.w, h: t.h, d: t.d }, mat)!
  const b = bakedModelMeshes({ type: t.id, w: t.w, h: t.h, d: t.d, flip: true }, mat)!
  for (let m = 0; m < a.length; m++) {
    const pa = a[m].geometry.getAttribute('position'), pb = b[m].geometry.getAttribute('position')
    const na = a[m].geometry.getAttribute('normal'), nb = b[m].geometry.getAttribute('normal')
    for (let i = 0; i < pa.count; i += 3) {
      // 반전한 삼각형은 (0, 2, 1) 순서: 점 0은 같은 자리, 법선은 x만 반대
      assert.ok(Math.abs(pb.getX(i) + pa.getX(i)) < 1e-6 && Math.abs(pb.getY(i) - pa.getY(i)) < 1e-6 && Math.abs(pb.getX(i + 1) + pa.getX(i + 2)) < 1e-6)
      assert.ok(Math.abs(nb.getX(i) + na.getX(i)) < 1e-4 && Math.abs(nb.getY(i) - na.getY(i)) < 1e-4 && Math.abs(nb.getZ(i) - na.getZ(i)) < 1e-4, `법선 ${m}:${i}`)
    }
  }
})

test('모델까지 보고 좌우 반전이 보이는지: 코너 소파는 다름, 라운지 소파는 같음, 상자만 같아도 모델이 다르면 다름', async () => {
  const { flipLooksSame, setModelFlipCheck } = await import('../src/interior/v2/scene2.ts')
  const { modelFlipSame } = await import('../src/interior/v2/kenney/modelSymmetry.ts')
  assert.equal(modelFlipSame('k_loungeSofaCorner'), false)
  assert.equal(modelFlipSame('k_loungeSofa'), true)
  assert.equal(modelFlipSame('tile'), true, '모델 없는 가구는 상자만 본다')
  setModelFlipCheck(modelFlipSame)
  try {
    assert.equal(flipLooksSame('k_loungeSofa'), true)
    assert.equal(flipLooksSame('k_loungeSofaCorner'), false)
    // 개수대·노트북: 상자로는 양쪽이 같지만 모델(수도꼭지·화면 위치)은 달라서 반전 버튼을 살려 둔다
    setModelFlipCheck(null)
    assert.equal(flipLooksSame('k_kitchenSink'), true); assert.equal(flipLooksSame('k_laptop'), true)
    setModelFlipCheck(modelFlipSame)
    assert.equal(flipLooksSame('k_kitchenSink'), false); assert.equal(flipLooksSame('k_laptop'), false)
  } finally { setModelFlipCheck(null) }
})
