// Kenney 모델 그리기: 목록의 모델 데이터(점·면, base64)를 three.js 메시로 바꾼다.
// 가구 묶음 안의 상자 메시는 숨기고(충돌·자리 계산은 상자 그대로) 같은 자리에 모델을 넣는다. 내보내기도 같은 방식.
// 모양 계산 결과는 종류마다 한 번만 만들어 두고, 메시마다 재질은 따로 만든다(선택 강조가 가구마다 따로 켜져야 한다).
import * as THREE from 'three'
import type { Plan } from '../../Plan.ts'
import type { ModelData } from '../kenney/types.ts'
import { furnitureTypeV2 } from '../catalog2.ts'
import { BORROW } from '../kenney/borrow.ts'
import { setModelFlipCheck } from '../scene2.ts'
import { modelFlipSame } from '../kenney/modelSymmetry.ts'
import { hasHq, hqFlipSame, hqParts } from '../hq/models.ts'
import { contactShadow, hqMaterial } from './hqMaterials.ts'

// 우클릭 메뉴의 "좌우 반전": 모델로 보이는 가구는 모델 모양도 양쪽이 같아야 반전해도 같아 보인다
// 고급 모양이 양쪽이 다르면(서랍이 한쪽인 책상 등) 반전할 수 있게 한다
setModelFlipCheck((id) => { const t = furnitureTypeV2(id); return modelFlipSame(id) && (!t || !hasHq(id) || hqFlipSame(id, t.w, t.d, t.h, t.color)) })

// 가구 모양 단계: simple = 모두 상자, normal = 모델이 있는 가구는 모델(기본 가구는 빌린 Kenney 모델),
// high = 기본 가구 26가지를 우리가 직접 만든 고급 모양으로 (둥근 모서리 + 나무결·천·도자기·금속 재질). 고급 모양이 없는 가구는 보통과 같다
export type Detail = 'simple' | 'normal' | 'high'
export const DETAILS: Detail[] = ['simple', 'normal', 'high']
export const DETAIL_NAME: Record<Detail, string> = { simple: '간단', normal: '보통', high: '고급' }
export const DETAIL_READY: Record<Detail, boolean> = { simple: true, normal: true, high: true }
export const MODELS_KEY = 'archi-build-models'
// 예전 저장값: 'off' → 간단, 'on'·없음 → 보통
export function parseDetail(v: string | null): Detail {
  if (v === 'off' || v === 'simple') return 'simple'
  return v === 'high' ? 'high' : 'normal'
}
export function loadDetail(): Detail { try { return parseDetail(localStorage.getItem(MODELS_KEY)) } catch { return 'normal' } }
export const modelsOn = (d: Detail) => d !== 'simple'
// 그리기 쪽에 넘기는 값: false = 상자만, true = 보통 모델, 'high' = 고급 모양
export type ModelLevel = boolean | 'high'
export const modelLevel = (d: Detail): ModelLevel => (d === 'simple' ? false : d === 'high' ? 'high' : true)

const bytes = (b64: string) => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u }
type Part = { color: string; position: Float32Array; normal: Float32Array }
const cache = new Map<string, Part[]>()

// 모델 데이터 → 재질별 (점, 법선). 면마다 꺾인 법선(로우폴리 느낌 그대로)
export function decodeModel(id: string, m: ModelData): Part[] {
  const hit = cache.get(id)
  if (hit) return hit
  const pb = bytes(m.pos), pos = new Int16Array(pb.buffer, pb.byteOffset, pb.byteLength / 2)
  const parts = m.parts.map((p) => {
    const ib = bytes(p.idx), idx = new Uint16Array(ib.buffer, ib.byteOffset, ib.byteLength / 2)
    const position = new Float32Array(idx.length * 3)
    for (let i = 0; i < idx.length; i++) for (let k = 0; k < 3; k++) position[i * 3 + k] = pos[idx[i] * 3 + k] / 10
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(position, 3))
    g.computeVertexNormals()
    const normal = (g.getAttribute('normal') as THREE.BufferAttribute).array as Float32Array
    g.dispose()
    return { color: p.color, position, normal }
  })
  cache.set(id, parts)
  return parts
}

// 재질 만들기: 색 → 재질. 내보내기는 형식(선화·색선화)에 맞춘 재질을 넘긴다
export type ModelMat = (color: string) => THREE.Material
const defaultMat: ModelMat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0 })

// 종류 하나의 모델 조각들. 점 p는 (p × s + o)로 옮기면 그 종류의 기본 크기(cm, 바닥 가운데 원점)에 맞는다.
// tint: 이 색인 면은 가구 색으로 칠한다 (null이면 안 바꿈). base: 가구 색이 없을 때 쓸 색 (기본 가구는 자기 색)
type V3 = [number, number, number]
type Placed = { parts: Part[]; s: V3; o: V3 }
type Plan3 = { pieces: Placed[]; tint: string | null; base?: string }
const bboxCache = new Map<string, { min: V3; max: V3 }>()
function bbox(id: string, parts: Part[]) {
  const hit = bboxCache.get(id)
  if (hit) return hit
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity]
  for (const p of parts) for (let i = 0; i < p.position.length; i += 3) for (let k = 0; k < 3; k++) { const v = p.position[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v }
  const b = { min, max }
  bboxCache.set(id, b)
  return b
}
export function modelPlan(typeId: string): Plan3 | null {
  const t = furnitureTypeV2(typeId)
  if (!t) return null
  if (t.model) return { pieces: [{ parts: decodeModel(t.id, t.model), s: [1, 1, 1], o: [0, 0, 0] }], tint: t.color }
  const b = BORROW[t.id]
  if (!b) return null
  const pieces: Placed[] = []
  for (const pc of b.pieces) {
    const k = furnitureTypeV2(pc.k)
    if (!k?.model) return null
    const parts = decodeModel(k.id, k.model)
    if (pc.w === undefined) { pieces.push({ parts, s: [t.w / k.w, t.h / k.h, t.d / k.d], o: [0, 0, 0] }); continue }
    const { min, max } = bbox(k.id, parts)
    const s: V3 = [pc.w / (max[0] - min[0]), (pc.h ?? t.h) / (max[1] - min[1]), (pc.d ?? t.d) / (max[2] - min[2])]
    pieces.push({ parts, s, o: [(pc.x ?? 0) - ((min[0] + max[0]) / 2) * s[0], (pc.y ?? 0) - min[1] * s[1], (pc.z ?? 0) - ((min[2] + max[2]) / 2) * s[2]] })
  }
  const first = furnitureTypeV2(b.pieces[0].k)
  return { pieces, tint: b.tint === false ? null : b.tint ?? first?.color ?? null, base: t.color }
}
export const hasModel = (typeId: string) => !!modelPlan(typeId)

// 종류 하나의 모델 묶음 (기본 크기, 바닥 가운데가 원점). color: 대표 색 재질을 이 색으로 (가구 색 바꾸기)
export function modelGroup(typeId: string, color?: string, mat: ModelMat = defaultMat): THREE.Group | null {
  const mp = modelPlan(typeId)
  if (!mp) return null
  const paint = color ?? mp.base
  const g = new THREE.Group()
  for (const pc of mp.pieces) {
    const pg = new THREE.Group()
    pg.scale.set(...pc.s); pg.position.set(...pc.o)
    for (const p of pc.parts) {
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(p.position, 3))
      geo.setAttribute('normal', new THREE.BufferAttribute(p.normal, 3))
      const mesh = new THREE.Mesh(geo, mat(paint && p.color === mp.tint ? paint : p.color))
      mesh.castShadow = true; mesh.receiveShadow = true
      mesh.userData.model = true
      pg.add(mesh)
    }
    g.add(pg)
  }
  return g
}

// 가구 하나의 고급 모양 묶음 (실제 크기, 바닥 가운데가 원점). mat을 주면 그 재질로 (도면 내보내기), 없으면 고급 재질
export function hqGroup(f: { type: string; w: number; h: number; d: number; color?: string }, baseColor: string, mat?: ModelMat): THREE.Group | null {
  if (!hasHq(f.type)) return null
  const parts = hqParts(f.type, f.w, f.d, f.h, f.color ?? baseColor)
  if (!parts) return null
  const g = new THREE.Group()
  for (const p of parts) {
    const mesh = new THREE.Mesh(p.geo, mat ? mat(p.mat.slice(p.mat.indexOf('|') + 1)) : hqMaterial(p.mat))
    mesh.castShadow = true; mesh.receiveShadow = true
    mesh.userData.model = true; mesh.userData.hq = true
    g.add(mesh)
  }
  return g
}

// 가구 묶음들에 모델 입히기: 모델이 있는 종류만. 크기를 바꾼 가구는 배율로 맞춘다. 넣은 모델 메시 목록을 돌려준다
const NO_SHADOW = new Set(['pendant', 'upper', 'rug'])
// hq: 고급 모양이 있는 종류는 그것을 쓴다 (가구의 실제 크기대로 새로 만든 모양이라 배율을 걸지 않는다)
export function dressModels(groups: Map<string, THREE.Group>, plan: Plan, mat?: ModelMat, hq = false): THREE.Mesh[] {
  const out: THREE.Mesh[] = []
  for (const [fid, g] of groups) {
    const f = plan.furniture.find((q) => q.id === fid)
    const t = f && furnitureTypeV2(f.type)
    if (!f || !t) continue
    const hg = hq ? hqGroup(f, t.color, mat) : null
    if (hg) {
      for (const c of g.children) c.visible = false
      if ((f as { flip?: boolean }).flip) hg.scale.x = -1
      hg.traverse((o) => { o.userData.ref = g.userData.ref; if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh) })
      hg.userData.modelRoot = true
      // 바닥에 놓인 가구 밑에 부드러운 그늘 (천장등·상부장·러그는 빼고, 도면 내보내기에도 안 넣는다)
      const sh = !mat && !NO_SHADOW.has(f.type) ? contactShadow(f.w, f.d) : null
      if (sh) hg.add(sh)
      g.add(hg)
      continue
    }
    const mg = modelGroup(t.id, f.color, mat)
    if (!mg) continue
    for (const c of g.children) c.visible = false
    mg.scale.set(((f as { flip?: boolean }).flip ? -1 : 1) * (f.w / t.w), f.h / t.h, f.d / t.d) // 좌우 반전은 x 배율을 음수로
    mg.traverse((o) => { o.userData.ref = g.userData.ref; if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh) })
    mg.userData.modelRoot = true
    g.add(mg)
  }
  return out
}

// 3D 파일용: 가구 하나의 모델을 m 단위로 굳힌 메시들 (크기 배율까지 점에 넣고, 법선은 다시 계산).
// 원점은 가구 바닥 가운데, 회전 0. mat: 색 → 재질 (같은 색은 같은 재질 이름이 되게)
export function bakedModelMeshes(f: { type: string; w: number; h: number; d: number; color?: string; flip?: boolean }, mat: ModelMat): THREE.Mesh[] | null {
  const t = furnitureTypeV2(f.type)
  const mp = t && modelPlan(t.id)
  if (!t || !mp) return null
  const paint = f.color ?? mp.base
  const fx = (f.flip ? -1 : 1) * (f.w / t.w / 100), fy = f.h / t.h / 100, fz = f.d / t.d / 100
  return mp.pieces.flatMap((pc) => pc.parts.map((p) => {
    const pos = new Float32Array(p.position.length)
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] = (p.position[i] * pc.s[0] + pc.o[0]) * fx
      pos[i + 1] = (p.position[i + 1] * pc.s[1] + pc.o[1]) * fy
      pos[i + 2] = (p.position[i + 2] * pc.s[2] + pc.o[2]) * fz
    }
    // 좌우 반전: 삼각형마다 두 점을 바꿔 감는 방향을 되돌린다 (앞면이 바깥을 보게)
    if (f.flip) for (let i = 0; i < pos.length; i += 9) for (let k = 0; k < 3; k++) { const a = pos[i + 3 + k]; pos[i + 3 + k] = pos[i + 6 + k]; pos[i + 6 + k] = a }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.computeVertexNormals()
    return new THREE.Mesh(geo, mat(paint && p.color === mp.tint ? paint : p.color))
  }))
}
