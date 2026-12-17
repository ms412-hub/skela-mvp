// 모델이 왼쪽·오른쪽 똑같은 모양인지 (좌우 반전해도 똑같아 보이는지). 모델은 바닥 가운데가 원점이라 x → -x로 비춰 본다.
// 점 좌표는 0.1cm 단위 정수라 x만 ±1 차이까지 같은 점으로 본다. 색이 다른 면은 다른 점으로 친다
import { furnitureTypeV2 } from '../catalog2.ts'
import { BORROW } from './borrow.ts'

const cache = new Map<string, boolean>()
const bytes = (b64: string) => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u }

export function modelFlipSame(typeId: string): boolean {
  const hit = cache.get(typeId)
  if (hit !== undefined) return hit
  // 기본 가구가 빌린 모델: 가운데 놓인 조각 하나면 그 모델로 보고, 여러 조각이면 다르다고 친다 (반전 메뉴를 열어 둔다)
  const b = BORROW[typeId]
  if (b) { const p = b.pieces[0], same = b.pieces.length === 1 && !p.x && !p.z && modelFlipSame(p.k); cache.set(typeId, same); return same }
  const m = furnitureTypeV2(typeId)?.model
  if (!m) return true // 모델이 없으면 상자만 보면 된다
  const pb = bytes(m.pos), pos = new Int16Array(pb.buffer, pb.byteOffset, pb.byteLength / 2)
  const have = new Set<string>(), pts: [string, number, number, number][] = []
  for (const p of m.parts) {
    const ib = bytes(p.idx), idx = new Uint16Array(ib.buffer, ib.byteOffset, ib.byteLength / 2)
    for (const v of idx) { const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2]; have.add(`${p.color}:${x},${y},${z}`); pts.push([p.color, x, y, z]) }
  }
  const same = pts.every(([c, x, y, z]) => have.has(`${c}:${-x},${y},${z}`) || have.has(`${c}:${-x - 1},${y},${z}`) || have.has(`${c}:${-x + 1},${y},${z}`))
  cache.set(typeId, same)
  return same
}
