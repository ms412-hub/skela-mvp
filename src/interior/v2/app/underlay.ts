// 밑그림: 도면 사진을 평면도에 반투명하게 깔고, 그 위에 벽을 따라 그린다. 건물마다 이 브라우저에만 기억한다
import * as THREE from 'three'
import * as P from '../../Plan.ts'
import { underlayRect, type Underlay } from '../drawings.ts'
import { S } from './state.ts'
import { toast } from './dom.ts'
import { scene } from './scene.ts'

export type SavedUnderlay = Underlay & { url: string }
const KEY = (id: string) => `archi-build-underlay:${id}`
const MAX_SIDE = 2000 // 저장 크기를 줄이려고 긴 변을 이만큼으로 줄인다

let cur: SavedUnderlay | null = null
let loadedFor: string | null = null
let tex: THREE.Texture | null = null
let texUrl = ''
const mat = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false })
export const underlayMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat)
underlayMesh.rotation.x = -Math.PI / 2 // 사진 위쪽 = 평면도 위쪽
underlayMesh.renderOrder = 15 // 평면도 위에 반투명하게 덮어 벽과 같이 보이게
underlayMesh.visible = false
underlayMesh.raycast = () => {}

export const underlay = () => { ensureLoaded(); return cur }
function ensureLoaded() {
  if (loadedFor === S.buildingId) return
  loadedFor = S.buildingId
  try { const raw = localStorage.getItem(KEY(S.buildingId)); cur = raw ? (JSON.parse(raw) as SavedUnderlay) : null } catch { cur = null }
}
function persist() {
  try {
    if (cur) localStorage.setItem(KEY(S.buildingId), JSON.stringify(cur))
    else localStorage.removeItem(KEY(S.buildingId))
  } catch { toast('밑그림이 커서 이 브라우저에 저장하지 못했어요. 새로고침하면 사라져요.') }
}
export function setUnderlay(u: SavedUnderlay | null) {
  ensureLoaded()
  cur = u
  persist()
  syncUnderlay()
}
export function patchUnderlay(p: Partial<SavedUnderlay>) { const u = underlay(); if (u) setUnderlay({ ...u, ...p }) }

// 화면과 맞추기: 장면을 다시 만든 뒤·보기를 바꾼 뒤·값을 바꾼 뒤
export function syncUnderlay() {
  ensureLoaded()
  if (!underlayMesh.parent) scene.add(underlayMesh)
  if (!cur) { underlayMesh.visible = false; return }
  if (texUrl !== cur.url) {
    tex?.dispose()
    tex = new THREE.TextureLoader().load(cur.url)
    tex.colorSpace = THREE.SRGBColorSpace
    texUrl = cur.url
    mat.map = tex
    mat.needsUpdate = true
  }
  const r = underlayRect(cur)
  underlayMesh.scale.set(r.x1 - r.x0, r.y1 - r.y0, 1)
  underlayMesh.position.set(cur.x, 3, cur.y)
  mat.opacity = cur.opacity
  underlayMesh.visible = cur.show && S.view === 'plan'
}

// 사진 파일 → 줄인 JPG. 처음 자리는 지금 평면 가운데, 가로 길이는 지금 집 폭(벽이 없으면 10m)
export function readUnderlayFile(file: File): Promise<SavedUnderlay> {
  return new Promise((res, rej) => {
    if (!file.type.startsWith('image/')) { rej(new Error('사진 파일(PNG·JPG)을 골라주세요.')); return }
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
      const cv = document.createElement('canvas')
      cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k))
      const c = cv.getContext('2d') as CanvasRenderingContext2D
      c.fillStyle = '#ffffff'; c.fillRect(0, 0, cv.width, cv.height)
      c.drawImage(img, 0, 0, cv.width, cv.height)
      const b = P.planBounds(S.plan)
      const has = S.plan.walls.length > 0
      res({ url: cv.toDataURL('image/jpeg', 0.82), aspect: cv.width / cv.height, x: Math.round((b.x0 + b.x1) / 2), y: Math.round((b.y0 + b.y1) / 2), w: has ? Math.round(b.x1 - b.x0) : 1000, opacity: 0.5, show: true })
    }
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('사진을 읽지 못했어요.')) }
    img.src = url
  })
}
