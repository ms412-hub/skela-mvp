// 벽·바닥 재질(질감) 검사: 저장·불러오기, 새 층 이어받기, 무늬 좌표(실제 cm 크기·벽 조각끼리 이어짐), 그리기
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import * as P from '../src/interior/Plan.ts'
import * as PR from '../src/interior/v2/project.ts'
import { FLOOR_TEX, WALL_TEX, TEX_INFO, floorTexOf, wallTexOf, exteriorTexOf, isFloorTex, isWallTex } from '../src/interior/v2/surfaces.ts'
import { setSurfaceUV, surfaceMaterial } from '../src/interior/v2/app/surfaceTex.ts'
import { addBoxes } from '../src/interior/v2/app/sceneBoxes.ts'
import { buildBoxesV2 } from '../src/interior/v2/scene2.ts'

function room(): P.Plan {
  let p = P.emptyPlan()
  const pts = [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }, { x: 0, y: 300 }]
  for (let i = 0; i < 4; i++) p = P.addWall(p, pts[i], pts[(i + 1) % 4])
  return p
}

test('재질 목록: 이름이 겹치지 않고 모두 크기·느낌 값이 있다', () => {
  for (const list of [FLOOR_TEX, WALL_TEX]) {
    assert.equal(new Set(list.map((t) => t.id)).size, list.length)
    for (const t of list) { assert.ok(TEX_INFO[t.id], t.id); assert.ok(TEX_INFO[t.id].size > 0); assert.ok(t.label) }
  }
  assert.ok(isFloorTex('wood') && !isFloorTex('brick') && !isFloorTex(3))
  assert.ok(isWallTex('brick') && !isWallTex('carpet'))
})

test('예전 저장(재질 없음)은 기본값: 바닥 나무 마루, 벽·바깥벽 페인트', () => {
  const p = room()
  assert.equal(p.floorTex, undefined)
  assert.equal(floorTexOf(p), 'wood')
  assert.equal(wallTexOf(p), 'plain')
  assert.equal(exteriorTexOf(PR.newProject(p)), 'plain')
})

test('평면도 파일: 재질은 저장·불러오기되고, 이상한 값은 버린다', () => {
  const p = { ...room(), floorTex: 'marble' as const, wallTex: 'brick' as const }
  const back = P.fromPlanFile(JSON.parse(JSON.stringify(P.toPlanFile(p))))
  assert.equal(back.floorTex, 'marble')
  assert.equal(back.wallTex, 'brick')
  const bad = P.fromPlanFile({ format: 'skela-interior-plan', version: 1, plan: { ...room(), floorTex: 'brick', wallTex: '<script>' } })
  assert.equal(bad.floorTex, undefined)
  assert.equal(bad.wallTex, undefined)
})

test('프로젝트 파일: 바깥벽 재질 저장, 새 층은 아래층 재질을 이어받는다', () => {
  let pr = { ...PR.newProject({ ...room(), floorTex: 'tile' as const, wallTex: 'wallpaper' as const }), exteriorTex: 'brick' as const }
  const back = PR.fromAnyFile(JSON.parse(JSON.stringify(PR.toProjectFile(pr)))).project
  assert.equal(back.exteriorTex, 'brick')
  assert.equal(back.floors[0].plan.floorTex, 'tile')
  const junk = PR.fromAnyFile(JSON.parse(JSON.stringify({ ...PR.toProjectFile(pr), project: { ...pr, exteriorTex: 'carpet' } }))).project
  assert.equal(junk.exteriorTex, undefined, '바닥 재질은 바깥벽에 못 쓴다')
  pr = PR.addFloor(pr)
  const top = pr.floors[pr.floors.length - 1].plan
  assert.equal(top.floorTex, 'tile')
  assert.equal(top.wallTex, 'wallpaper')
})

test('무늬 좌표: 실제 cm 크기로 붙는다 (무늬 한 장 = size cm)', () => {
  const g = new THREE.BoxGeometry(320, 2, 160)
  setSurfaceUV(g, 160, 0, 0, 0)
  const uv = g.getAttribute('uv'), nor = g.getAttribute('normal')
  let us: number[] = []
  for (let i = 0; i < uv.count; i++) if (nor.getY(i) > 0.5) us.push(uv.getX(i))
  assert.ok(Math.abs(Math.max(...us) - Math.min(...us) - 2) < 1e-6, '320cm 바닥 = 무늬 2장')
  // 바닥 가운데를 옮기면 무늬도 같이 옮겨 붙어 세계 좌표 기준이 된다
  const g2 = new THREE.BoxGeometry(320, 2, 160)
  setSurfaceUV(g2, 160, 160, 0, 0)
  us = []
  for (let i = 0; i < uv.count; i++) if (nor.getY(i) > 0.5) us.push(g2.getAttribute('uv').getX(i))
  assert.ok(Math.abs(Math.min(...us) - 0) < 1e-6)
})

test('문으로 나뉜 벽 조각끼리 무늬가 이어진다', () => {
  let p = room()
  p = P.addOpening(p, p.walls[0].id, 0.5, 'door')
  const g = new THREE.Group()
  addBoxes(g, { ...p, wallTex: 'brick' }, buildBoxesV2({ ...p, wallTex: 'brick' }), 0, false, undefined, undefined, false, true)
  const pieces = g.children.filter((o) => (o as THREE.Mesh).isMesh && String((o as THREE.Mesh).userData.wallId) === p.walls[0].id) as THREE.Mesh[]
  assert.ok(pieces.length >= 3, '문 왼쪽·오른쪽·위')
  // 벽 앞면(+z) 점마다: 세계 좌표의 벽 방향 거리 / 100cm = u
  for (const m of pieces) {
    const pos = m.geometry.getAttribute('position'), nor = m.geometry.getAttribute('normal'), uv = m.geometry.getAttribute('uv')
    for (let i = 0; i < pos.count; i++) {
      if (nor.getZ(i) < 0.5) continue
      const wx = m.position.x + pos.getX(i) // 첫 벽은 x축 방향(회전 0)
      assert.ok(Math.abs(uv.getX(i) - wx / TEX_INFO.brick.size) < 1e-6)
      assert.ok(Math.abs(uv.getY(i) - (m.position.y + pos.getY(i)) / TEX_INFO.brick.size) < 1e-6)
    }
  }
})

test('그리기: 무늬 끄면(간단) 예전과 같고, 켜도 그림판이 없으면 색만 칠한다', () => {
  const p = { ...room(), floorTex: 'tile' as const, wallTex: 'brick' as const }
  const off = new THREE.Group()
  addBoxes(off, p, buildBoxesV2(p), 0, false)
  const floorOff = off.children.find((o) => o.userData.ref?.kind === 'floor') as THREE.Mesh
  assert.equal((floorOff.material as THREE.MeshStandardMaterial).roughness, 0.85, '간단: 예전 재질 그대로')
  const on = new THREE.Group()
  addBoxes(on, p, buildBoxesV2(p), 0, false, undefined, { color: '#ffffff', tex: 'stone' }, false, true)
  const floorOn = on.children.find((o) => o.userData.ref?.kind === 'floor') as THREE.Mesh
  const fm = floorOn.material as THREE.MeshStandardMaterial
  assert.equal(fm.color.getHexString(), p.floorColor.slice(1), '고른 바닥색은 그대로')
  assert.equal(fm.roughness, TEX_INFO.tile.rough)
  assert.equal(fm.map, null, '시험 환경(그림판 없음)에서는 무늬 없이 색만')
  const m = surfaceMaterial('plain', true, '#123456')
  assert.equal(m.map, null)
  assert.equal(m.color.getHexString(), '123456')
})

/* ───── 방마다 다른 바닥 ───── */
import { setRoomFloor, roomFloorMap, roomFloorOf, roomAt } from '../src/interior/v2/roomFloors.ts'
import { roomRects, roomIndexAt } from '../src/interior/v2/cad.ts'

// 400×300 집을 가운데 벽(x=200)으로 나눈 두 방, 가운데 벽에 문
function twoRooms(): P.Plan {
  let p = room()
  p = P.addWall(p, { x: 200, y: 0 }, { x: 200, y: 300 })
  return P.addOpening(p, p.walls[4].id, 0.5, 'door')
}

test('방 바닥: 한 방만 바꾸고, 같은 방을 다시 바꾸면 덮어쓰고, 되돌리면 지운다', () => {
  let p = twoRooms()
  const L = { x: 100, y: 150 }, R = { x: 300, y: 150 }
  const li = roomIndexAt(p, L), ri = roomIndexAt(p, R)
  assert.ok(li >= 0 && ri >= 0 && li !== ri, '두 방으로 나뉜다')
  assert.equal(roomFloorOf(p, li).own, false)
  p = setRoomFloor(p, L, { tex: 'tile', color: '#dddddd' })
  assert.deepEqual(roomFloorOf(p, li), { tex: 'tile', color: '#dddddd', own: true })
  assert.equal(roomFloorOf(p, ri).own, false, '옆 방은 그대로')
  p = setRoomFloor(p, { x: 60, y: 60 }, { tex: 'marble', color: '#ffffff' }) // 같은 방 다른 자리
  assert.equal(p.roomFloors?.length, 1, '같은 방은 하나만')
  assert.equal(roomFloorOf(p, li).tex, 'marble')
  assert.equal(setRoomFloor(p, { x: 900, y: 900 }, { tex: 'tile', color: '#000000' }), p, '집 밖은 무시')
  p = setRoomFloor(p, L, null)
  assert.equal(p.roomFloors, undefined, '되돌리면 칸이 사라진다')
  assert.ok(roomAt(twoRooms(), L)?.area! > 3)
})

test('방 바닥 판: 그 방만 덮고 벽 너머로 넘지 않는다', () => {
  const p = twoRooms()
  const li = roomIndexAt(p, { x: 100, y: 150 })
  const rects = roomRects(p, li)
  assert.ok(rects.length >= 1)
  const area = rects.reduce((s, r) => s + (r.x1 - r.x0) * (r.y1 - r.y0), 0) / 10000
  assert.ok(area > 1.8 * 2.9 * 0.95 && area < 2.0 * 3.0 * 1.15, `넓이 ${area}`)
  const minX = Math.min(...rects.map((r) => r.x0)), maxX = Math.max(...rects.map((r) => r.x1))
  const minY = Math.min(...rects.map((r) => r.y0)), maxY = Math.max(...rects.map((r) => r.y1))
  const t = p.walls[0].thickness / 2
  assert.ok(minX <= t + 0.5 && minX >= -t, `왼쪽 벽 면까지 빈틈 없음 ${minX}`)
  assert.ok(maxX >= 200 - t - 0.5 && maxX <= 200 + t, `가운데 벽을 넘지 않음 ${maxX}`)
  assert.ok(minY <= t + 0.5 && maxY >= 300 - t - 0.5)
})

test('방 바닥: 저장·불러오기, 이상한 값은 버린다', () => {
  const p = setRoomFloor(twoRooms(), { x: 100, y: 150 }, { tex: 'carpet', color: '#aa3344' })
  const back = P.fromPlanFile(JSON.parse(JSON.stringify(P.toPlanFile(p))))
  assert.deepEqual(back.roomFloors, [{ at: { x: 100, y: 150 }, tex: 'carpet', color: '#aa3344' }])
  const bad = P.fromPlanFile({ format: 'skela-interior-plan', version: 1, plan: { ...p, roomFloors: [{ at: { x: 1, y: 1 }, tex: 'brick', color: '#000000' }, { at: 'x', tex: 'tile', color: '#000000' }, { at: { x: 1, y: 1 }, tex: 'tile', color: 'red' }] } })
  assert.equal(bad.roomFloors, undefined)
})

test('그리기: 바꾼 방 위에만 판이 하나 생기고, 누르면 바닥으로 잡힌다', () => {
  const p = setRoomFloor(twoRooms(), { x: 100, y: 150 }, { tex: 'tile', color: '#cccccc' })
  const g = new THREE.Group()
  addBoxes(g, p, buildBoxesV2(p), 0, false, undefined, undefined, false, true)
  const plates = g.children.filter((o) => o.userData.roomFloor !== undefined) as THREE.Mesh[]
  assert.equal(plates.length, 1)
  assert.equal(plates[0].userData.ref.kind, 'floor')
  assert.ok(plates[0].position.y > 0 && plates[0].position.y < 1, '층 바닥 바로 위')
  const box = new THREE.Box3().setFromObject(plates[0])
  assert.ok(box.max.x <= 210 && box.min.x >= -10, '왼쪽 방 안')
  assert.equal((plates[0].material as THREE.MeshStandardMaterial).color.getHexString(), 'cccccc')
  assert.equal(roomFloorMap(p).size, 1)
  // 내보내기 선화(matFor)에는 판을 넣지 않는다
  const g2 = new THREE.Group()
  addBoxes(g2, p, buildBoxesV2(p), 0, false, () => new THREE.MeshBasicMaterial())
  assert.equal(g2.children.filter((o) => o.userData.roomFloor !== undefined).length, 0)
})

test('방 바닥 색: 직접 안 고른 색은 재질에 맞춰 바뀌고, 직접 고른 색은 그대로', async () => {
  const { colorForTex } = await import('../src/interior/v2/roomFloors.ts')
  const { FLOOR_SUGGEST } = await import('../src/interior/v2/surfaces.ts')
  const p = twoRooms()
  assert.equal(colorForTex(p, { tex: 'wood', color: p.floorColor }, 'tile'), FLOOR_SUGGEST.tile, '층 바닥색 → 타일 추천색')
  assert.equal(colorForTex(p, { tex: 'tile', color: FLOOR_SUGGEST.tile }, 'marble'), FLOOR_SUGGEST.marble, '추천색 → 새 추천색')
  assert.equal(colorForTex(p, { tex: 'tile', color: '#123456' }, 'marble'), '#123456', '직접 고른 색은 그대로')
})

/* ───── 방마다 다른 벽 ───── */
test('방 벽: 한 방만 바꾸고, 저장·불러오기, 되돌리기', async () => {
  const { setRoomWall, roomWallOf, colorForWallTex } = await import('../src/interior/v2/roomFloors.ts')
  const { WALL_SUGGEST } = await import('../src/interior/v2/surfaces.ts')
  let p = twoRooms()
  const L = { x: 100, y: 150 }, li = roomIndexAt(p, L), ri = roomIndexAt(p, { x: 300, y: 150 })
  p = setRoomWall(p, L, { tex: 'brick', color: WALL_SUGGEST.brick })
  assert.deepEqual(roomWallOf(p, li), { tex: 'brick', color: WALL_SUGGEST.brick, own: true })
  assert.equal(roomWallOf(p, ri).own, false)
  const back = P.fromPlanFile(JSON.parse(JSON.stringify(P.toPlanFile(p))))
  assert.equal(back.roomWalls?.[0].tex, 'brick')
  const bad = P.fromPlanFile({ format: 'skela-interior-plan', version: 1, plan: { ...p, roomWalls: [{ at: { x: 1, y: 1 }, tex: 'carpet', color: '#000000' }] } })
  assert.equal(bad.roomWalls, undefined, '바닥 재질은 벽에 못 쓴다')
  assert.equal(setRoomWall(p, L, null).roomWalls, undefined)
  assert.equal(colorForWallTex(p, { tex: 'plain', color: p.wallColor }, 'wood'), WALL_SUGGEST.wood)
  assert.equal(colorForWallTex(p, { tex: 'brick', color: '#123456' }, 'wood'), '#123456')
})

test('벽 면 나누기: 가운데 벽은 양쪽이 다른 방, 바깥벽은 안쪽만, 두 방에 닿는 벽은 둘로 나뉜다', async () => {
  const { wallSideRuns } = await import('../src/interior/v2/roomFloors.ts')
  const p = twoRooms()
  const li = roomIndexAt(p, { x: 100, y: 150 }), ri = roomIndexAt(p, { x: 300, y: 150 })
  const boxes = buildBoxesV2(p).filter((b) => b.kind === 'wall')
  // 위쪽 바깥벽(0,0)→(400,0): 안쪽(+z, 아래)은 왼쪽 방 → 오른쪽 방, 바깥쪽(-z)은 없음
  const top = boxes.find((b) => b.id.startsWith(p.walls[0].id))!
  const inner = wallSideRuns(p, top, 1)
  assert.deepEqual(inner.map((r) => r.idx), [li, ri])
  assert.ok(Math.abs(inner[0].s0 + top.w / 2) < 1e-6 && Math.abs(inner[1].s1 - top.w / 2) < 1e-6, '양 끝까지 빈틈 없음')
  const cut = inner[0].s1 + top.cx // 나뉘는 자리(세계 x)
  assert.ok(cut > 190 && cut < 210, `가운데 벽 자리에서 나뉨 ${cut}`)
  assert.deepEqual(wallSideRuns(p, top, -1), [])
  // 가운데 벽 조각 하나: 양쪽이 서로 다른 방
  const mid = boxes.find((b) => b.id.startsWith(p.walls[4].id))!
  const s1 = wallSideRuns(p, mid, 1).map((r) => r.idx), s2 = wallSideRuns(p, mid, -1).map((r) => r.idx)
  assert.equal(s1.length, 1); assert.equal(s2.length, 1)
  assert.deepEqual(new Set([s1[0], s2[0]]), new Set([li, ri]))
})

test('그리기: 바꾼 방 쪽 벽 면에만 겉면이 붙는다', async () => {
  const { setRoomWall } = await import('../src/interior/v2/roomFloors.ts')
  const p = setRoomWall(twoRooms(), { x: 100, y: 150 }, { tex: 'brick', color: '#b8694c' })
  const g = new THREE.Group()
  addBoxes(g, p, buildBoxesV2(p), 0, false, undefined, { color: '#ffffff' }, false, true)
  const skins: THREE.Mesh[] = []
  g.traverse((o) => { if (o.userData.roomWall !== undefined) skins.push(o as THREE.Mesh) })
  assert.ok(skins.length >= 5, `왼쪽 방 벽 면들 ${skins.length}`)
  const li = roomIndexAt(p, { x: 100, y: 150 })
  for (const s of skins) {
    assert.equal(s.userData.roomWall, li)
    const c = new THREE.Vector3(); s.getWorldPosition(c)
    assert.ok(c.x < 205, `왼쪽 방 쪽에만 ${c.x.toFixed(1)}`)
    assert.ok(s.userData.skin, '벽 흐림 때 같이 흐려진다')
  }
  // 바깥 겉면은 그대로 있다
  let ext = 0
  g.traverse((o) => { if (o.userData.skin && o.userData.roomWall === undefined) ext++ })
  assert.ok(ext >= 4)
})

test('층 재질 고르기: 다른 재질이면 어울리는 색으로, 같은 재질이면 그대로', async () => {
  const { pickSurface, WALL_SUGGEST, FLOOR_SUGGEST } = await import('../src/interior/v2/surfaces.ts')
  assert.deepEqual(pickSurface({ tex: 'plain', color: '#efe9df' }, 'brick', WALL_SUGGEST), { tex: 'brick', color: WALL_SUGGEST.brick })
  assert.deepEqual(pickSurface({ tex: 'wood', color: '#a7835f' }, 'marble', FLOOR_SUGGEST), { tex: 'marble', color: FLOOR_SUGGEST.marble })
  assert.deepEqual(pickSurface({ tex: 'brick', color: '#123456' }, 'brick', WALL_SUGGEST), { tex: 'brick', color: '#123456' }, '같은 재질: 직접 고른 색 유지')
  for (const t of WALL_TEX) assert.match(WALL_SUGGEST[t.id], /^#[0-9a-f]{6}$/)
  for (const t of FLOOR_TEX) assert.match(FLOOR_SUGGEST[t.id], /^#[0-9a-f]{6}$/)
})
