import test from 'node:test'
import assert from 'node:assert/strict'
import * as L from '../src/interior/v2/library.ts'
import { BUILDING_TEMPLATES } from '../src/interior/v2/projectTemplates.ts'

const mem = (): L.KV & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) } }
const house = () => BUILDING_TEMPLATES.find((t) => t.id === 'house-1')!.build()
const apt = () => BUILDING_TEMPLATES.find((t) => t.id === 'apt-three')!.build()

test('처음: 예전 저장분이 있으면 그것을 첫 건물로 옮긴다', () => {
  const kv = mem()
  const id = L.ensureLibrary(kv, () => ({ ...apt(), name: '예전 작업' }), house, 'house', 1)
  assert.equal(L.listBuildings(kv).length, 1)
  assert.equal(L.loadBuilding(kv, id)?.name, '예전 작업')
  assert.equal(L.getCurrent(kv), id)
})
test('처음: 아무것도 없으면 예시 건물을 만든다', () => {
  const kv = mem()
  const id = L.ensureLibrary(kv, () => null, house, 'house', 1)
  assert.equal(L.listBuildings(kv)[0].kind, 'house')
  assert.equal(L.loadBuilding(kv, id)?.name, '단독주택 (1층)')
})
test('건물 여러 개: 따로 저장되고 최근 수정 순으로 나온다', () => {
  const kv = mem()
  const a = L.createBuilding(kv, apt(), 'apartment', 10)
  const b = L.createBuilding(kv, house(), 'house', 20)
  assert.deepEqual(L.listBuildings(kv).map((e) => e.id), [b, a])
  L.saveBuilding(kv, a, { ...L.loadBuilding(kv, a)!, name: '바뀐 아파트' }, 30)
  assert.deepEqual(L.listBuildings(kv).map((e) => e.id), [a, b])
  assert.equal(L.loadBuilding(kv, b)?.name, '단독주택 (1층)') // 다른 건물은 그대로
  assert.equal(L.listBuildings(kv)[0].name, '바뀐 아파트')
})
test('복제·이름 바꾸기·삭제', () => {
  const kv = mem()
  const a = L.createBuilding(kv, house(), 'house', 1)
  L.setThumb(kv, a, 'data:x')
  const c = L.duplicateBuilding(kv, a, 2)!
  assert.notEqual(c, a)
  assert.equal(L.loadBuilding(kv, c)?.name, '단독주택 (1층) 사본')
  assert.equal(L.listBuildings(kv).find((e) => e.id === c)?.thumb, 'data:x')
  assert.equal(L.renameBuilding(kv, c, '  우리 집  ', 3), true)
  assert.equal(L.loadBuilding(kv, c)?.name, '우리 집')
  assert.equal(L.renameBuilding(kv, c, '   ', 4), false)
  L.setCurrent(kv, c)
  L.deleteBuilding(kv, c)
  assert.equal(L.loadBuilding(kv, c), null)
  assert.equal(L.getCurrent(kv), null)
  assert.equal(L.ensureLibrary(kv, () => null, house, 'house', 5), a) // 남은 건물로 연다
})
test('목록이 망가져 있어도 예시 건물로 다시 시작한다', () => {
  const kv = mem()
  kv.set(L.LIB_KEY, '{not json')
  const id = L.ensureLibrary(kv, () => null, house, 'house', 1)
  assert.ok(L.loadBuilding(kv, id))
})

test('예전 저장 칸들의 작업을 각각 따로 건물로 가져오고, 다시 열어도 또 가져오지 않는다', () => {
  const kv = mem()
  const cur = L.ensureLibrary(kv, () => apt(), house, 'house', 1) // 지금 칸(r15)은 처음에 옮겨짐
  kv.set('old-r14', JSON.stringify({ format: 'skela-room-project', version: 2, project: { ...house(), name: '내가 하던 집' } }))
  kv.set('old-r13', '{broken')
  const made = L.importOldSaves(kv, ['cur-r15', 'old-r14', 'old-r13', 'old-r12'], 100, ['cur-r15'])
  assert.equal(made.length, 1)
  assert.equal(L.loadBuilding(kv, made[0])?.name, '내가 하던 집 · 예전 작업')
  assert.equal(L.listBuildings(kv).length, 2)
  assert.equal(L.getCurrent(kv), cur) // 지금 연 건물은 그대로
  assert.deepEqual(L.importOldSaves(kv, ['cur-r15', 'old-r14', 'old-r13', 'old-r12'], 200, ['cur-r15']), [])
  L.deleteBuilding(kv, made[0])
  assert.deepEqual(L.importOldSaves(kv, ['old-r14'], 300), []) // 지운 것을 되살리지 않는다
})
