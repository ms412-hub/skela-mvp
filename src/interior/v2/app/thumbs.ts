// 가구 미리보기 그림: 작은 화면 밖 그리기 판에서 종류마다 한 번 그려 두고(그림 주소) 다시 쓴다.
// 모델이 있으면 모델, 없으면 상자로 그린다. 보이는 칸부터 조금씩 그려서 화면이 멈추지 않게 한다.
import * as THREE from 'three'
import { furnitureTypeV2 } from '../catalog2.ts'
import { modelGroup } from './models.ts'

const SIZE = 128
const urls = new Map<string, string>()
let renderer: THREE.WebGLRenderer | null = null
let failed = false
const scene = new THREE.Scene()
scene.add(new THREE.HemisphereLight(0xffffff, 0x9a948a, 2.2))
const key = new THREE.DirectionalLight(0xffffff, 1.6)
key.position.set(1, 2, 1.6)
scene.add(key)
const cam = new THREE.PerspectiveCamera(30, 1, 1, 10000)

function boxesGroup(id: string): THREE.Group | null {
  const t = furnitureTypeV2(id)
  if (!t) return null
  const g = new THREE.Group()
  for (const b of t.boxes) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(b.w, 0.5), Math.max(b.h, 0.5), Math.max(b.d, 0.5)), new THREE.MeshStandardMaterial({ color: b.color ?? t.color, roughness: 0.75 }))
    m.position.set(b.x, b.y + b.h / 2, b.z)
    g.add(m)
  }
  return g
}

// 종류 하나를 그려 그림 주소로. 그릴 수 없으면(WebGL 없음) 빈 문자열
export function thumbUrl(id: string): string {
  const hit = urls.get(id)
  if (hit !== undefined) return hit
  if (failed) return ''
  try {
    renderer ??= new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.setSize(SIZE, SIZE, false)
    renderer.setClearColor(0x000000, 0)
  } catch { failed = true; return '' }
  const obj = modelGroup(id) ?? boxesGroup(id)
  if (!obj) { urls.set(id, ''); return '' }
  scene.add(obj)
  const box = new THREE.Box3().setFromObject(obj), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3())
  const r = Math.max(s.length() / 2, 10)
  const dist = r / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2)) * 1.02
  const dir = new THREE.Vector3(0.62, 0.55, 1).normalize() // 앞(+z) 오른쪽 위에서 본다
  cam.position.copy(c).addScaledVector(dir, dist)
  cam.near = dist / 10; cam.far = dist * 10
  cam.lookAt(c)
  cam.updateProjectionMatrix()
  renderer.render(scene, cam)
  const url = renderer.domElement.toDataURL('image/png')
  scene.remove(obj)
  obj.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose() } })
  urls.set(id, url)
  return url
}

// 보이는 그림 칸(img[data-thumb])을 차례로 채운다. 한 번에 몇 개씩만 그린다
const queue: HTMLImageElement[] = []
let busy = false
function pump() {
  busy = true
  const t0 = performance.now()
  while (queue.length && performance.now() - t0 < 12) {
    const img = queue.shift()!
    if (img.src) continue
    const url = thumbUrl(img.dataset.thumb ?? '')
    if (url) img.src = url
    else img.classList.add('nothumb')
  }
  if (queue.length) requestAnimationFrame(pump)
  else busy = false
}
let io: IntersectionObserver | null = null
export function watchThumbs(root: HTMLElement) {
  io ??= new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { const img = e.target as HTMLImageElement; io!.unobserve(img); if (!img.src) queue.push(img) }
    if (queue.length && !busy) requestAnimationFrame(pump)
  }, { root: null, rootMargin: '120px' })
  root.querySelectorAll<HTMLImageElement>('img[data-thumb]').forEach((img) => { if (!img.src) io!.observe(img) })
}
export const thumbsMade = () => [...urls.values()].filter(Boolean).length
