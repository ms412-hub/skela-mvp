// 집 짓기 명령어: 줄마다 실행·검사, 실패한 줄만 취소
import test from 'node:test'
import assert from 'node:assert/strict'
import { runScript, findType, inspectScene, type Rooms } from '../src/interior/v2/script.ts'
import { isFree } from '../src/interior/v2/placement.ts'
import { isOutside } from '../src/interior/v2/house.ts'
import type { Plan } from '../src/interior/Plan.ts'

const empty = (): Plan => ({ name: 't', floorColor: '#fff', wallColor: '#fff', walls: [], openings: [], furniture: [] })
const okAll = (r: ReturnType<typeof runScript>) => r.results.every((x) => x.ok)

const HOUSE = `# 작은 집
방 거실 500x400
방 침실 350x400 거실 오른쪽
문 거실-침실
문 거실 아래
창 거실 아래
창 침실 위 2
가구 침대 침실 위벽
가구 소파 거실 왼쪽벽
가구 탁자 거실 가운데
가구 의자 탁자 앞`

test('예시 집: 모든 줄이 성공하고, 방·문·창·가구가 생긴다', () => {
  const r = runScript(empty(), HOUSE)
  assert.ok(okAll(r), r.results.filter((x) => !x.ok).map((x) => `${x.line}: ${x.msg}`).join('\n'))
  assert.equal(r.rooms.size, 2)
  assert.deepEqual(r.rooms.get('침실'), { x0: 500, y0: 0, x1: 850, y1: 400 })
  assert.equal(r.plan.openings.filter((o) => o.kind === 'door').length, 2)
  assert.equal(r.plan.openings.filter((o) => o.kind === 'window').length, 3)
  assert.equal(r.plan.furniture.length, 4)
  assert.match(r.summary, /10줄 중 10줄 성공/)
})

test('공유 벽은 한 번만 생긴다 (두 방 사이 벽이 겹치지 않음)', () => {
  const r = runScript(empty(), '방 거실 500x400\n방 침실 350x400 거실 오른쪽')
  const atX500 = r.plan.walls.filter((w) => w.a.x === 500 && w.b.x === 500)
  const len = atX500.reduce((s, w) => s + Math.abs(w.b.y - w.a.y), 0)
  assert.equal(len, 400, '경계 벽 길이 합은 400')
})

test('벽 쪽 가구: 뒤가 그 벽에 붙고, 앞은 방 안을 본다', () => {
  const r = runScript(empty(), HOUSE)
  const bed = r.plan.furniture.find((f) => f.type === 'bed')!
  assert.equal(bed.rot, 0, '위벽 → 0°')
  assert.ok(Math.abs(bed.y - bed.d / 2 - 5) <= 1, `뒤가 위벽 안쪽 면(y=5)에 붙음: ${bed.y}`)
  assert.ok(bed.x > 500 && bed.x < 850, '침실 안')
  const sofa = r.plan.furniture.find((f) => f.type === 'sofa')!
  assert.equal(sofa.rot, 270, '왼쪽벽 → 270°')
  assert.ok(Math.abs(sofa.x - sofa.d / 2 - 5) <= 1, `뒤가 왼쪽벽에 붙음: ${sofa.x}`)
  for (const f of r.plan.furniture) {
    assert.ok(isFree(r.plan, f), `${f.type} 안 겹침`)
    assert.ok(!isOutside(r.plan, { x: f.x, y: f.y }), `${f.type} 집 안`)
  }
})

test('"<가구> 앞": 그 가구를 마주 보고 앞에 놓인다', () => {
  const r = runScript(empty(), HOUSE)
  const t = r.plan.furniture.find((f) => f.type === 'table')!, c = r.plan.furniture.find((f) => f.type === 'chair')!
  assert.equal((c.rot - t.rot + 360) % 360, 180, '마주 봄')
  assert.ok(isFree(r.plan, c), '의자가 탁자와 겹치지 않음')
})

test('실패한 줄은 그 줄만 취소, 나머지는 계속 (이유와 제안이 짧게)', () => {
  const r = runScript(empty(), '방 거실 400x300\n가구 침대 부엌 위벽\n가구 침댜 거실 위벽\n방 거실 300x300\n가구 침대 거실 위벽\n날다 하늘')
  const [a, b, c, d, e, f] = r.results
  assert.ok(a.ok && e.ok)
  assert.ok(!b.ok && /부엌.*없어요.*거실/.test(b.msg), b.msg)
  assert.ok(!c.ok && /없어요/.test(c.msg), c.msg)
  assert.ok(!d.ok && /이미 있어요/.test(d.msg), d.msg)
  assert.ok(!f.ok && /모르는 명령/.test(f.msg), f.msg)
  assert.equal(r.plan.furniture.length, 1)
  assert.match(r.summary, /6줄 중 2줄 성공 · 4줄 취소/)
})

test('겹치는 방, 자리 없는 가구, 안 닿는 방 사이 문은 거절', () => {
  const r = runScript(empty(), '방 거실 400x300\n방 창고 200x200\n방 침실 300x300 거실 아래\n문 창고-침실')
  // 방 창고는 기준 없이 마지막 방(거실) 오른쪽에 붙는다
  assert.ok(r.results[1].ok, r.results[1].msg)
  assert.deepEqual(r.rooms.get('창고'), { x0: 400, y0: 0, x1: 600, y1: 200 })
  assert.ok(r.results[2].ok)
  assert.ok(!r.results[3].ok && /맞닿아 있지 않아요/.test(r.results[3].msg), r.results[3].msg)
  const small = runScript(empty(), '방 화장실 120x120\n가구 침대 화장실 가운데')
  assert.ok(!small.results[1].ok && /빈자리가 없어요/.test(small.results[1].msg), small.results[1].msg)
  const over = runScript(empty(), '방 거실 400x300\n방 침실 300x300 거실 오른쪽\n방 서재 300x300 침실 왼쪽')
  assert.ok(!over.results[2].ok && /겹쳐요/.test(over.results[2].msg), over.results[2].msg)
})

test('뒤붙임: | 반전 · | 돌리기 · | 맞추기', () => {
  const r = runScript(empty(), '방 거실 500x400\n가구 탁자 거실 가운데\n가구 의자 탁자 옆 | 반전\n가구 바 의자 거실 가운데 | 돌리기 45\n가구 의자 거실 가운데 | 맞추기\n가구 의자 거실 가운데 | 날기')
  assert.ok(r.results.slice(0, 5).every((x) => x.ok), r.results.map((x) => x.msg).join('\n'))
  const chairs = r.plan.furniture.filter((f) => f.type === 'chair')
  assert.equal((chairs[0] as { flip?: boolean }).flip, true)
  assert.equal(r.plan.furniture.find((f) => f.type === 'stool')!.rot, 45)
  assert.equal(chairs[1].rot % 90, 0)
  assert.ok(!r.results[5].ok && /모르는 말/.test(r.results[5].msg))
})

test('지우기, 방 이름 기억(이어서 실행), 장면 요약', () => {
  const rooms: Rooms = new Map()
  let r = runScript(empty(), '방 거실 400x300\n가구 소파 거실 아래벽', rooms)
  r = runScript(r.plan, '가구 탁자 거실 가운데\n지우기 소파', rooms)
  assert.ok(okAll(r), r.results.map((x) => x.msg).join('\n'))
  assert.deepEqual(r.plan.furniture.map((f) => f.type), ['table'])
  const s = inspectScene(r.plan, rooms)
  assert.match(s, /거실 400×300/); assert.match(s, /탁자\(/)
})

test('가구 이름 찾기: 정확한 이름 > id > 일부', () => {
  assert.equal(findType('침대')?.id, 'bed')
  assert.equal(findType('bed')?.id, 'bed')
  assert.equal(findType('의자')?.id, 'chair')
  assert.equal(findType('바 의자')?.id, 'stool')
  assert.equal(findType('없는가구이름'), null)
})

test('벽이 이미 있는 땅: 첫 방은 그 집 오른쪽에 붙고, 기존 벽을 가로지르는 방은 거절', () => {
  const base = runScript(empty(), '방 기존 400x300\n방 옆방 200x300 기존 오른쪽').plan // x=400에 벽이 지나감
  const r = runScript(base, '방 새방 300x300\n방 가로 300x200 새방 왼쪽')
  assert.ok(r.results[0].ok, r.results[0].msg)
  assert.deepEqual(r.rooms.get('새방'), { x0: 600, y0: 0, x1: 900, y1: 300 })
  assert.ok(!r.results[1].ok && /벽이 지나가요/.test(r.results[1].msg), r.results[1].msg)
})

test('예시에 쓰는 이름: 협탁을 침대 옆에 놓을 수 있다', () => {
  const r = runScript(empty(), '방 침실 350x400\n가구 침대 침실 위벽\n가구 협탁 침대 옆')
  assert.ok(r.results.every((x) => x.ok), r.results.map((x) => x.msg).join('\n'))
  const bed = r.plan.furniture[0], n = r.plan.furniture[1]
  assert.equal(n.rot, bed.rot)
  assert.ok(Math.abs(n.y - n.d / 2 - (bed.y - bed.d / 2)) <= 1, '뒤가 침대 뒤와 같은 줄')
})
