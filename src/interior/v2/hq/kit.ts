// 고급 가구 모양을 만드는 도구 상자 (화면 API 없음: three.js 도형 계산만, 단독 테스트 가능)
// 모서리가 둥근 상자·원기둥·돌려 만든 모양(회전체)·둥근 덩어리를 가구 자리 좌표(cm)로 쌓고, 같은 재질끼리 하나로 합친다.
// 좌표: 가구 바닥 가운데가 원점. x 좌우, y 위, z 앞뒤(뒤가 -z, 앞이 +z).
// 재질은 "종류|색" 글자로만 적어 두고(예: wood|#8a6f55), 실제 재질은 화면 쪽(app/hqMaterials.ts)에서 만든다.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export type MatKind = 'wood' | 'fabric' | 'paint' | 'metal' | 'ceramic' | 'glass' | 'mirror' | 'leaf' | 'stone' | 'glow' | 'paper'
export type MatKey = `${MatKind}|${string}`
export const mk = (kind: MatKind, color: string): MatKey => `${kind}|${color}`

// 무늬 한 장이 덮는 크기(cm). 나무결·천 무늬를 실제 크기로 붙일 때 쓴다
export const HQ_TEX_SIZE: Partial<Record<MatKind, number>> = { wood: 90, fabric: 24, stone: 120 }

// 상자 모양에 맞춘 무늬 좌표: 면이 보는 방향에 따라 나머지 두 축을 쓴다. grain: 나무결이 흐르는 축(무늬의 u 방향)
function projUV(geo: THREE.BufferGeometry, size: number, grain: 'x' | 'y' | 'z') {
  const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal')
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    const p = { x: pos.getX(i), y: pos.getY(i), z: pos.getZ(i) }
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i))
    const face: 'x' | 'y' | 'z' = ax >= ay && ax >= az ? 'x' : ay >= az ? 'y' : 'z'
    const rest = (['x', 'y', 'z'] as const).filter((k) => k !== face)
    const u = rest.includes(grain) ? grain : rest[0], v = rest.find((k) => k !== u)!
    uv[i * 2] = p[u] / size; uv[i * 2 + 1] = p[v] / size
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

// 늘 같은 모양이 나오게 정해진 씨앗으로 섞는 수 (책 두께·잎 자리 등)
export function seeded(seed: number) {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

type Opt = { r?: number; grain?: 'x' | 'y' | 'z'; rx?: number; ry?: number; rz?: number }
export class Kit {
  private parts = new Map<MatKey, THREE.BufferGeometry[]>()
  private add(mat: MatKey, g: THREE.BufferGeometry, x: number, y: number, z: number, o: Opt, dims: [number, number, number]) {
    if (o.rx || o.ry || o.rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)))
    g.translate(x, y, z)
    const kind = mat.split('|')[0] as MatKind, size = HQ_TEX_SIZE[kind]
    // 나무결은 따로 정하지 않으면 그 조각의 가장 긴 쪽으로 흐른다
    const longest = dims[0] >= dims[1] && dims[0] >= dims[2] ? 'x' : dims[1] >= dims[2] ? 'y' : 'z'
    if (size) projUV(g, size, o.grain ?? longest)
    else if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2))
    const list = this.parts.get(mat) ?? []
    list.push(g); this.parts.set(mat, list)
  }
  // 모서리가 둥근 상자. (x, z): 가운데, y: 바닥 높이, r: 둥근 정도(cm)
  box(mat: MatKey, x: number, y: number, z: number, w: number, h: number, d: number, o: Opt = {}) {
    if (w <= 0 || h <= 0 || d <= 0) return this
    const r = Math.min(o.r ?? 1, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01)
    // 아주 작은 둥글림(책·얇은 판)은 그냥 상자: 점 수를 아낀다. 클수록 더 잘게 나눠 매끈하게
    const g = r <= 0.3 ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, r > 5 ? 3 : r > 0.9 ? 2 : 1, r)
    this.add(mat, g, x, y + h / 2, z, o, [w, h, d])
    return this
  }
  // 원기둥 (위·아래 반지름이 다르면 끝이 가는 다리). y: 바닥 높이. 눕히면(rx·rz) y는 가운데 높이
  cyl(mat: MatKey, x: number, y: number, z: number, rTop: number, rBot: number, h: number, o: Opt & { seg?: number } = {}) {
    if (h <= 0) return this
    const lying = !!(o.rx || o.rz)
    this.add(mat, new THREE.CylinderGeometry(rTop, rBot, h, o.seg ?? 18), x, lying ? y : y + h / 2, z, o, [rBot * 2, h, rBot * 2])
    return this
  }
  // 돌려 만든 모양: [반지름, 높이] 점들을 y축 둘레로 돌린다 (화분·등갓·변기). sx, sz: 타원으로 늘리기
  lathe(mat: MatKey, x: number, y: number, z: number, pts: [number, number][], o: Opt & { sx?: number; sz?: number; seg?: number } = {}) {
    const g = new THREE.LatheGeometry(pts.map(([r, yy]) => new THREE.Vector2(Math.max(0.001, r), yy)), o.seg ?? 28)
    g.scale(o.sx ?? 1, 1, o.sz ?? 1)
    outward(g)
    g.computeVertexNormals()
    // 한 바퀴 돌아 만나는 이음매: 첫 줄과 끝 줄의 법선을 같게 맞춰 세로 줄이 안 보이게
    const nor = g.getAttribute('normal'), seg = o.seg ?? 28, np = pts.length
    for (let j = 0; j < np; j++) {
      const a = j, b = seg * np + j
      const nx = nor.getX(a) + nor.getX(b), ny = nor.getY(a) + nor.getY(b), nz = nor.getZ(a) + nor.getZ(b), len = Math.hypot(nx, ny, nz) || 1
      nor.setXYZ(a, nx / len, ny / len, nz / len); nor.setXYZ(b, nx / len, ny / len, nz / len)
    }
    const maxR = Math.max(...pts.map((p) => p[0]))
    this.add(mat, g, x, y, z, o, [maxR * 2, 1, maxR * 2])
    return this
  }
  // 둥근 덩어리 (가운데 x, y, z와 세 방향 반지름): 잎·쿠션 같은 것
  blob(mat: MatKey, x: number, y: number, z: number, rx: number, ry: number, rz: number, o: Opt = {}) {
    const g = new THREE.SphereGeometry(1, 10, 7)
    g.scale(rx, ry, rz)
    g.computeVertexNormals()
    this.add(mat, g, x, y, z, o, [rx, ry, rz])
    return this
  }
  // 고리 (세탁기 문 테두리·의자 발걸이). 기본은 바닥에 누운 고리, o.rx로 세운다
  ring(mat: MatKey, x: number, y: number, z: number, radius: number, tube: number, o: Opt & { sx?: number; sz?: number } = {}) {
    const g: THREE.BufferGeometry = new THREE.TorusGeometry(radius, tube, 10, 32)
    g.rotateX(Math.PI / 2)
    if (o.sx || o.sz) { g.scale(o.sx ?? 1, 1, o.sz ?? 1); g.computeVertexNormals() }
    this.add(mat, g, x, y, z, o, [radius * 2, tube * 2, radius * 2])
    return this
  }
  // 가운데가 뚫린 둥근 네모 통 (욕조·세면대 벽): 바깥 w×d, 벽 두께 t, 높이 h
  tub(mat: MatKey, x: number, y: number, z: number, w: number, d: number, h: number, t: number, r: number) {
    const rr = (s: THREE.Shape | THREE.Path, ww: number, dd: number, rad: number) => {
      const x0 = -ww / 2, y0 = -dd / 2, q = Math.min(rad, ww / 2 - 0.1, dd / 2 - 0.1)
      s.moveTo(x0 + q, y0); s.lineTo(x0 + ww - q, y0); s.quadraticCurveTo(x0 + ww, y0, x0 + ww, y0 + q)
      s.lineTo(x0 + ww, y0 + dd - q); s.quadraticCurveTo(x0 + ww, y0 + dd, x0 + ww - q, y0 + dd)
      s.lineTo(x0 + q, y0 + dd); s.quadraticCurveTo(x0, y0 + dd, x0, y0 + dd - q)
      s.lineTo(x0, y0 + q); s.quadraticCurveTo(x0, y0, x0 + q, y0)
    }
    const bev = Math.min(1.2, t / 3) // 모서리를 깎는 만큼 바깥은 줄이고 안쪽 구멍은 넓혀 둔다 (깎으면서 다시 그만큼 불어난다)
    const shape = new THREE.Shape(); rr(shape, w - bev * 2, d - bev * 2, r)
    const hole = new THREE.Path(); rr(hole, w - t * 2 + bev * 2, d - t * 2 + bev * 2, Math.max(1, r - t)); shape.holes.push(hole)
    const g: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, { depth: h - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 3, curveSegments: 8 })
    g.rotateX(-Math.PI / 2) // 모양의 y(깊이)가 -z로, 올린 방향이 +y로
    g.translate(0, bev, 0)
    const gi = (g.index ? g : indexed(g))
    this.add(mat, gi, x, y, z, {}, [w, h, d])
    return this
  }
  // 재질별로 하나씩 합친 도형
  build(): { mat: MatKey; geo: THREE.BufferGeometry }[] {
    const out: { mat: MatKey; geo: THREE.BufferGeometry }[] = []
    for (const [mat, list] of this.parts) {
      const clean = list.map((g) => { const c = g.index ? g : indexed(g); for (const k of Object.keys(c.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') c.deleteAttribute(k); return c })
      const geo = clean.length === 1 ? clean[0] : mergeGeometries(clean, false)
      if (geo) out.push({ mat, geo })
    }
    return out
  }
}
// 닫힌 모양의 면이 바깥을 보게: 삼각형들의 부호 있는 부피가 음수면 감는 방향을 뒤집는다
function outward(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position'), ix = g.index!
  let vol = 0, cy = 0
  for (let i = 0; i < p.count; i++) cy += p.getY(i) / p.count
  for (let i = 0; i < ix.count; i += 3) {
    const a = ix.getX(i), b = ix.getX(i + 1), c = ix.getX(i + 2)
    const ax = p.getX(a), ay = p.getY(a) - cy, az = p.getZ(a), bx = p.getX(b), by = p.getY(b) - cy, bz = p.getZ(b), cx = p.getX(c), cyy = p.getY(c) - cy, cz = p.getZ(c)
    vol += ax * (by * cz - bz * cyy) - ay * (bx * cz - bz * cx) + az * (bx * cyy - by * cx)
  }
  if (vol >= 0) return
  const arr = ix.array as Uint16Array | Uint32Array
  for (let i = 0; i < arr.length; i += 3) { const t = arr[i + 1]; arr[i + 1] = arr[i + 2]; arr[i + 2] = t }
  ix.needsUpdate = true
}
// 색인 없는 도형에 0,1,2… 색인을 붙인다 (합치려면 모두 같은 꼴이어야 한다)
function indexed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.getAttribute('position').count, idx = new Uint32Array(n)
  for (let i = 0; i < n; i++) idx[i] = i
  g.setIndex(new THREE.BufferAttribute(idx, 1))
  return g
}

/* ───── 색 도우미 ───── */
const hex2 = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')
const rgb = (c: string): [number, number, number] => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]
// 두 색 섞기 (t = 0이면 a, 1이면 b)
export function mix(a: string, b: string, t: number): string {
  const p = rgb(a), q = rgb(b)
  return `#${hex2(p[0] + (q[0] - p[0]) * t)}${hex2(p[1] + (q[1] - p[1]) * t)}${hex2(p[2] + (q[2] - p[2]) * t)}`
}
export const lighten = (c: string, t: number) => mix(c, '#ffffff', t)
export const darken = (c: string, t: number) => mix(c, '#000000', t)
