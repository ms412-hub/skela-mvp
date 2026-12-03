// 지붕을 three.js 메시로 만든다. 맨 위층 벽 위(층 간격 높이)에 얹는다
import * as THREE from 'three'
import * as P from '../../Plan.ts'
import * as PR from '../project.ts'
import { FLAT, gableDims } from '../roof.ts'

// base: 지금 그리는 기준 높이(걷기에서는 지금 층 바닥이 0이므로 그 층 높이를 뺀다)
export function buildRoof(p: PR.Project, base = 0): THREE.Group | null {
  const roof = p.roof
  if (!roof || roof.kind === 'none' || !p.floors.length) return null
  const top = p.floors[p.floors.length - 1]
  const b = P.planBounds(top.plan)
  const y0 = PR.floorElevation(p, top.id) + p.floorGap - base
  const g = new THREE.Group()
  g.name = 'roof'
  const roofMat = new THREE.MeshStandardMaterial({ color: roof.color, roughness: 0.85, side: THREE.DoubleSide })
  if (roof.kind === 'flat') {
    const w = b.x1 - b.x0, d = b.y1 - b.y0, cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 20, FLAT.thick, d + 20), roofMat)
    slab.position.set(cx, y0 + FLAT.thick / 2, cz)
    g.add(slab)
    const t = FLAT.parapetThick, h = FLAT.parapet, yp = y0 + FLAT.thick + h / 2
    for (const [px, pz, pw, pd] of [[cx, b.y0 - 10 + t / 2, w + 20, t], [cx, b.y1 + 10 - t / 2, w + 20, t], [b.x0 - 10 + t / 2, cz, t, d + 20], [b.x1 + 10 - t / 2, cz, t, d + 20]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(pw, h, pd), roofMat)
      m.position.set(px, yp, pz)
      g.add(m)
    }
  } else {
    // 박공지붕: 용마루를 x축으로 두고 만든 뒤, 용마루가 y(=three z) 방향이면 90° 돌린다
    const d = gableDims(b)
    const L = d.len / 2, H = d.half, eave = y0 - d.eaveDrop, ridge = eave + d.rise
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
    const slope = (s: 1 | -1) => {
      const geo = new THREE.BufferGeometry().setFromPoints([v(-L, eave, s * H), v(L, eave, s * H), v(L, ridge, 0), v(-L, eave, s * H), v(L, ridge, 0), v(-L, ridge, 0)])
      geo.computeVertexNormals()
      return new THREE.Mesh(geo, roofMat)
    }
    // 박공(양 끝 세모 벽): 벽 위에서 용마루까지. 처마만큼 안쪽(벽 끝선)에 둔다
    const wallL = L - 40, wallH = H - 40, wallTop = y0
    const ridgeAtWall = ridge // 용마루 높이는 같다
    const gableMat = new THREE.MeshStandardMaterial({ color: p.exteriorColor ?? top.plan.wallColor, roughness: 0.8, side: THREE.DoubleSide })
    const tri = (x: number) => {
      const geo = new THREE.BufferGeometry().setFromPoints([v(x, wallTop, -wallH), v(x, wallTop, wallH), v(x, ridgeAtWall - 2, 0)])
      geo.computeVertexNormals()
      return new THREE.Mesh(geo, gableMat)
    }
    const r = new THREE.Group()
    r.add(slope(1), slope(-1), tri(-wallL), tri(wallL))
    r.position.set(d.cx, 0, d.cy)
    if (!d.alongX) r.rotation.y = Math.PI / 2
    g.add(r)
  }
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true } })
  return g
}
