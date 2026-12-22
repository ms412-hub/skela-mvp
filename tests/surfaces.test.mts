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
