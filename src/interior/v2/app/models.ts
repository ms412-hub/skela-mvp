// Kenney 모델 그리기: 목록의 모델 데이터(점·면, base64)를 three.js 메시로 바꾼다.
// 가구 묶음 안의 상자 메시는 숨기고(충돌·자리 계산은 상자 그대로) 같은 자리에 모델을 넣는다. 내보내기도 같은 방식.
// 모양 계산 결과는 종류마다 한 번만 만들어 두고, 메시마다 재질은 따로 만든다(선택 강조가 가구마다 따로 켜져야 한다).
import * as THREE from 'three'
import type { Plan } from '../../Plan.ts'
import type { ModelData } from '../kenney/types.ts'
import { furnitureTypeV2 } from '../catalog2.ts'
import { setModelFlipCheck } from '../scene2.ts'
import { modelFlipSame } from '../kenney/modelSymmetry.ts'

// 우클릭 메뉴의 "좌우 반전": 모델로 보이는 가구는 모델 모양도 양쪽이 같아야 반전해도 같아 보인다
setModelFlipCheck(modelFlipSame)

export const MODELS_KEY = 'archi-build-models'
export function loadModelsOn(): boolean { try { return localStorage.getItem(MODELS_KEY) !== 'off' } catch { return true } }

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

// 종류 하나의 모델 묶음 (기본 크기, 바닥 가운데가 원점). color: 대표 색 재질을 이 색으로 (가구 색 바꾸기)
export function modelGroup(typeId: string, color?: string, mat: ModelMat = defaultMat): THREE.Group | null {
  const t = furnitureTypeV2(typeId)
  if (!t?.model) return null
  const g = new THREE.Group()
  for (const p of decodeModel(t.id, t.model)) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(p.position, 3))
    geo.setAttribute('normal', new THREE.BufferAttribute(p.normal, 3))
    const mesh = new THREE.Mesh(geo, mat(color && p.color === t.color ? color : p.color))
    mesh.castShadow = true; mesh.receiveShadow = true
    mesh.userData.model = true
    g.add(mesh)
  }
  return g
}

// 가구 묶음들에 모델 입히기: 모델이 있는 종류만. 크기를 바꾼 가구는 배율로 맞춘다. 넣은 모델 메시 목록을 돌려준다
export function dressModels(groups: Map<string, THREE.Group>, plan: Plan, mat?: ModelMat): THREE.Mesh[] {
  const out: THREE.Mesh[] = []
  for (const [fid, g] of groups) {
    const f = plan.furniture.find((q) => q.id === fid)
    const t = f && furnitureTypeV2(f.type)
    if (!f || !t?.model) continue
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
  if (!t?.model) return null
  const sx = (f.flip ? -1 : 1) * (f.w / t.w / 100), sy = f.h / t.h / 100, sz = f.d / t.d / 100
  return decodeModel(t.id, t.model).map((p) => {
    const pos = new Float32Array(p.position.length)
    for (let i = 0; i < pos.length; i += 3) { pos[i] = p.position[i] * sx; pos[i + 1] = p.position[i + 1] * sy; pos[i + 2] = p.position[i + 2] * sz }
    // 좌우 반전: 삼각형마다 두 점을 바꿔 감는 방향을 되돌린다 (앞면이 바깥을 보게)
    if (f.flip) for (let i = 0; i < pos.length; i += 9) for (let k = 0; k < 3; k++) { const a = pos[i + 3 + k]; pos[i + 3 + k] = pos[i + 6 + k]; pos[i + 6 + k] = a }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.computeVertexNormals()
    return new THREE.Mesh(geo, mat(f.color && p.color === t.color ? f.color : p.color))
  })
}
