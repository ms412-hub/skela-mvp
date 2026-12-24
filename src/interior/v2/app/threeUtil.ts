// three.js 도우미 (앱 상태 없음)
import * as THREE from 'three'
import { aspectRatio, cameraBasis, toThree, type VCamera } from '../camera.ts'

export function disposeGroup(g: THREE.Object3D) {
  g.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh || (o as THREE.LineSegments).isLineSegments) { if (!m.geometry.userData.shared) m.geometry.dispose(); const mat = m.material; (Array.isArray(mat) ? mat : [mat]).forEach((x) => x.dispose()) }
  })
  g.clear()
}

export function addLights(s: THREE.Scene) {
  s.add(new THREE.HemisphereLight(0xffffff, 0x8a8478, 1.6))
  const sun = new THREE.DirectionalLight(0xffffff, 1.7)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0005
  s.add(sun, sun.target)
  return sun
}
export function aimSun(sun: THREE.DirectionalLight, b: { x0: number; y0: number; x1: number; y1: number }, top = 0) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2
  const size = Math.max(b.x1 - b.x0, b.y1 - b.y0, 300)
  sun.position.set(cx - size * 0.4, top + size * 1.2, cz - size * 0.7)
  sun.target.position.set(cx, 0, cz)
  const sc = sun.shadow.camera
  sc.left = sc.bottom = -size * 0.8; sc.right = sc.top = size * 0.8
  sc.near = 10; sc.far = size * 4 + top
  sc.updateProjectionMatrix()
}

/* ───── 가상 카메라 → three 카메라 ───── */
// 화면 비율(ar)이 카메라 비율과 다르면, 카메라 비율의 틀이 화면 안에 다 들어가도록 시야를 넓힌다(scale ≥ 1)
export function threeCam(c: VCamera, elev: number, ar: number, scale = 1): THREE.PerspectiveCamera | THREE.OrthographicCamera {
  const [px, py, pz] = toThree(c.pos, elev), [tx, ty, tz] = toThree(c.target, elev)
  const up = cameraBasis(c).worldUp
  let cam: THREE.PerspectiveCamera | THREE.OrthographicCamera
  if (c.projection === 'perspective') {
    const fov = (2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(c.fovDeg) / 2) * scale) * 180) / Math.PI
    cam = new THREE.PerspectiveCamera(fov, ar, 10, 30000)
  } else {
    const h = (c.orthoSpan * scale) / 2
    cam = new THREE.OrthographicCamera(-h * ar, h * ar, h, -h, 1, 30000)
  }
  cam.up.set(up[0], up[1], up[2])
  cam.position.set(px, py, pz)
  cam.lookAt(tx, ty, tz)
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld(true) // 시야 틀(CameraHelper)이 카메라 방향을 따라가려면 회전이 반영된 행렬이 필요하다 (lookAt만으로는 위치만 반영됨)
  return cam
}
// 화면 안에 카메라 비율 틀이 놓이는 자리 (CSS px)
export function frameRect(c: VCamera, W: number, H: number) {
  const ar = aspectRatio(c.aspect)
  const fw = W / H > ar ? H * ar : W, fh = W / H > ar ? H : W / ar
  return { x: (W - fw) / 2, y: (H - fh) / 2, w: fw, h: fh, scale: H / fh }
}
