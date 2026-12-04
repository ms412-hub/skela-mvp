// 단면 자르기: 3D 화면에서 건물을 판 하나로 잘라 속을 본다. 자른 면은 어둡게 채워 도면의 단면처럼 보이게 한다
import * as THREE from 'three'
import * as P from '../../Plan.ts'
import { gableDims } from '../roof.ts'
import { sectionPlane, keeps, type V3 } from '../drawings.ts'
import * as PR from '../project.ts'
import { S } from './state.ts'
import { cssVar } from './dom.ts'
import { renderer, scene, world } from './scene.ts'
import { viewBounds } from './view.ts'

// 건물 전체 높이: 모든 층 + 지붕 (지붕 높이는 쌓아 보기 맞춤과 같은 계산)
export function projectTop(p: PR.Project): number {
  const all = p.floors.map((f) => P.planBounds(f.plan))
  const b = { x0: Math.min(...all.map((q) => q.x0)), y0: Math.min(...all.map((q) => q.y0)), x1: Math.max(...all.map((q) => q.x1)), y1: Math.max(...all.map((q) => q.y1)) }
  const kind = p.roof?.kind ?? 'none'
  const roofH = kind === 'gable' ? gableDims(b).rise + 20 : kind === 'flat' ? 60 : 0
  return p.floors.length * p.floorGap + roofH
}
// 지금 3D 화면에서 자르는 높이 범위: 쌓아 보기면 건물 전체, 아니면 이 층 벽 높이
export function sectionTop(): number {
  if (S.stack) return projectTop(S.project)
  return Math.max(P.WALL_HEIGHT, ...S.plan.walls.map((w) => w.height))
}
export const sectionOn = () => S.view === '3d' && S.section.mode !== 'off'

// 자른 면 채우기: 닫힌 상자의 안쪽 면은 잘렸을 때만 보인다. 그 면을 어두운 색으로 그리면 단면이 꽉 찬 것처럼 읽힌다
// 재질은 부를 때마다 새로 만든다(편집 화면과 내보내기는 그리는 곳이 달라 재질을 같이 쓰면 꼬인다)
export function addCaps(root: THREE.Object3D) {
  const mat = new THREE.MeshBasicMaterial({ color: 0x2b302d, side: THREE.BackSide })
  const meshes: THREE.Mesh[] = []
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh || m.userData.cap || m.userData.skin) return
    const mm = m.material as THREE.MeshStandardMaterial
    if (mm.transparent && mm.opacity < 1 && m.userData.wallId === undefined) return // 유리는 비어 보여야 한다
    if (!(m.geometry as THREE.BufferGeometry).index && !(m.geometry instanceof THREE.BoxGeometry)) return // 지붕 같은 열린 면은 안쪽이 없다
    meshes.push(m)
  })
  for (const m of meshes) {
    const cap = new THREE.Mesh(m.geometry, mat)
    cap.userData.cap = true
    cap.raycast = () => {} // 고르기에는 걸리지 않는다
    m.add(cap)
  }
}
export function removeCaps(root: THREE.Object3D) {
  const caps: THREE.Object3D[] = []
  root.traverse((o) => { if (o.userData.cap) caps.push(o) })
  const mats = new Set<THREE.Material>()
  for (const c of caps) { mats.add((c as THREE.Mesh).material as THREE.Material); c.removeFromParent() }
  mats.forEach((m) => m.dispose())
}

// 자른 자리 테두리 (늘 보이게 깊이 검사 없이)
const lineGeo = new THREE.BufferGeometry()
const lineMat = new THREE.LineBasicMaterial({ color: 0x2c6b58, depthTest: false, transparent: true })
export const sectionLine = new THREE.LineLoop(lineGeo, lineMat)
sectionLine.renderOrder = 20
sectionLine.visible = false
sectionLine.raycast = () => {}

let plane: THREE.Plane | null = null
let capped = false
export const currentSectionPlane = () => plane

// 상태(S.section)와 화면을 맞춘다: 장면을 다시 만든 뒤·보기를 바꾼 뒤·슬라이더를 움직일 때 부른다
export function applySection() {
  if (!sectionLine.parent) scene.add(sectionLine)
  const pl = sectionOn() ? sectionPlane(S.section, viewBounds(), sectionTop()) : null
  plane = pl ? new THREE.Plane(new THREE.Vector3(...pl.normal), pl.constant) : null
  renderer.clippingPlanes = plane ? [plane] : []
  const needCaps = !!plane
  // 장면을 다시 만들면 뚜껑도 같이 사라지므로 늘 새로 붙인다
  removeCaps(world)
  if (needCaps) addCaps(world)
  capped = needCaps
  sectionLine.visible = !!pl
  if (pl) {
    // 테두리는 남는 쪽으로 살짝 띄워 잘리지 않게
    const n = pl.normal
    const pts = pl.quad.map((q) => new THREE.Vector3(q[0] + n[0] * 0.5, q[1] + n[1] * 0.5, q[2] + n[2] * 0.5))
    lineGeo.setFromPoints(pts)
    lineMat.color.set(cssVar('--accent'))
  }
}
export const sectionCapped = () => capped
// 잘려서 안 보이는 자리를 눌렀는지 (고르기에서 건너뛴다)
export function cutAway(p: THREE.Vector3): boolean {
  if (!plane) return false
  const v: V3 = [p.x, p.y, p.z]
  return !keeps({ normal: [plane.normal.x, plane.normal.y, plane.normal.z], constant: plane.constant }, v)
}
