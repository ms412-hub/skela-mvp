// 평면도 상자 목록 → three.js 메시. 편집 화면(interactive)에서는 가구 묶음·벽 흐림·벽 충돌·문짝 목록도 같이 돌려준다
import * as THREE from 'three'
import type { Plan } from '../../Plan.ts'
import * as P from '../../Plan.ts'
import type { SceneBox } from '../../geometry.ts'
import type { Ref } from './types.ts'
import type { Solid } from '../arrival.ts'
import { isOutside } from '../house.ts'
import { dressModels, type ModelLevel } from './models.ts'
import { floorTexOf, wallTexOf, TEX_INFO, type RoomWall, type WallTex } from '../surfaces.ts'
import { setSurfaceUV, surfaceMaterial } from './surfaceTex.ts'
import { roomRects, type Rect } from '../cad.ts'
import { roomFloorMap, roomWallMap, wallSideRuns } from '../roomFloors.ts'

export type WallFade = { mesh: THREE.Mesh; wallId: string; px: number; pz: number; nx: number; nz: number; inside: number; faded: boolean }
// 자동문: 문짝을 경첩(문 한쪽 끝) 축의 묶음(pivot)에 넣어 돌린다. 걷기 모드에서 가까이 가면 열린다
export type DoorLeaf = { pivot: THREE.Group; cx: number; cz: number; nx: number; nz: number; base: number; open: number; swing: number }
export type BuiltBoxes = { meshes: THREE.Mesh[]; furn: Map<string, THREE.Group>; fades: WallFade[]; solids: Solid[]; doors: DoorLeaf[] }

// 상자 목록 → 메시. 가구는 가구 묶음(회전 기준)으로 넣는다. elev: 층 높이. interactive: 편집 대상 층인지
// 바깥벽 겉면: 층마다 실내 벽 색이 달라도 집 바깥은 한 색으로 보이게, 벽의 바깥쪽 면에 얇은 겉면을 붙인다
export type ExteriorSkin = { color: string; tex?: WallTex }
// models: 모델이 있는 가구는 상자 대신 모델로 보여 준다. 이때 meshes(내보내기 선화용)는 숨긴 상자 대신 모델 메시를 담는다
export function addBoxes(target: THREE.Group, p: Plan, boxes: SceneBox[], elev: number, interactive: boolean, matFor?: (b: SceneBox) => THREE.Material, exterior?: ExteriorSkin, models: ModelLevel = false, textures = false): BuiltBoxes {
  const furn = new Map<string, THREE.Group>()
  const fades: WallFade[] = [], solids: Solid[] = [], doors: DoorLeaf[] = []
  const b = P.planBounds(p)
  const cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2
  const groups = new Map<string, THREE.Group>()
  const meshes: THREE.Mesh[] = []
  const roomWalls: Map<number, RoomWall> = matFor ? new Map() : roomWallMap(p)
  for (const box of boxes) {
    const glass = (box.opacity ?? 1) < 1
    // 벽·바닥 재질 무늬: "보통" 모양이고 화면용 재질(내보내기 선화 아님)일 때만. 무늬는 실제 cm 크기로 붙인다
    const surf = textures && !matFor && (box.kind === 'floor' || box.kind === 'wall') ? (box.kind === 'floor' ? floorTexOf(p) : wallTexOf(p)) : null
    const mat = matFor ? matFor(box)
      : surf ? surfaceMaterial(surf, box.kind === 'wall', box.color, box.kind === 'wall' ? { transparent: true, opacity: box.opacity ?? 1 } : {})
      : new THREE.MeshStandardMaterial({ color: box.color, roughness: box.kind === 'floor' ? 0.85 : glass ? 0.1 : 0.7, metalness: glass ? 0.1 : 0, transparent: glass || box.kind === 'wall', opacity: box.opacity ?? 1 })
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(box.w, box.h, box.d), mat)
    if (surf && surf !== 'plain') {
      const a = THREE.MathUtils.degToRad(box.rotDeg)
      if (box.kind === 'floor') setSurfaceUV(mesh.geometry, TEX_INFO[surf].size, box.cx, 0, box.cz)
      else setSurfaceUV(mesh.geometry, TEX_INFO[surf].size, box.cx * Math.cos(a) + box.cz * Math.sin(a), box.cy, 0) // 벽 조각끼리 무늬가 이어지게 벽을 따라 잰 자리
    }
    mesh.castShadow = box.kind !== 'floor' && !glass
    mesh.receiveShadow = true
    meshes.push(mesh)
    if (box.kind === 'furniture') {
      const fid = box.id.split(':')[0]
      const f = p.furniture.find((q) => q.id === fid)
      if (!f) continue
      let g = groups.get(fid)
      if (!g) {
        g = new THREE.Group()
        g.name = fid
        g.position.set(f.x, elev, f.y)
        g.rotation.y = -THREE.MathUtils.degToRad(f.rot)
        g.userData.ref = { kind: 'furniture', id: fid } satisfies Ref
        groups.set(fid, g)
        target.add(g)
        if (interactive) furn.set(fid, g)
      }
      const r = THREE.MathUtils.degToRad(f.rot), c = Math.cos(r), s = Math.sin(r)
      const dx = box.cx - f.x, dz = box.cz - f.y
      mesh.position.set(c * dx + s * dz, box.cy, -s * dx + c * dz)
      mesh.userData.ref = { kind: 'furniture', id: fid } satisfies Ref
      g.add(mesh)
      continue
    }
    mesh.position.set(box.cx, box.cy + elev, box.cz)
    mesh.rotation.y = -THREE.MathUtils.degToRad(box.rotDeg)
    if (box.kind === 'door' && interactive) {
      // 경첩은 문짝 왼쪽 끝(벽 방향 -u 쪽). 문짝은 경첩에서 +u 방향으로 w/2만큼 떨어져 있다
      const a = THREE.MathUtils.degToRad(box.rotDeg), ux = Math.cos(a), uz = Math.sin(a)
      const pivot = new THREE.Group()
      pivot.position.set(box.cx - ux * (box.w / 2), box.cy + elev, box.cz - uz * (box.w / 2))
      pivot.rotation.y = -a
      mesh.position.set(box.w / 2, 0, 0)
      mesh.rotation.y = 0
      mesh.userData.ref = { kind: 'opening', id: box.id.split(':')[0] } satisfies Ref
      pivot.add(mesh)
      target.add(pivot)
      doors.push({ pivot, cx: box.cx, cz: box.cz, nx: -Math.sin(a), nz: Math.cos(a), base: -a, open: 0, swing: 1 })
      continue
    }
    if (box.kind === 'floor') mesh.userData.ref = { kind: 'floor', id: 'floor' } satisfies Ref
    else if (box.kind === 'door' || box.kind === 'glass') mesh.userData.ref = { kind: 'opening', id: box.id.split(':')[0] } satisfies Ref
    else {
      const parts = box.id.split(':')
      mesh.userData.ref = (parts.length > 2 ? { kind: 'opening', id: parts[1] } : { kind: 'wall', id: parts[0] }) satisfies Ref
      mesh.userData.wallId = parts[0]
      if (exterior && box.kind === 'wall') {
        // 벽 상자의 +z 면이 법선 (-sin a, cos a) 쪽. 어느 쪽이 집 밖인지 보고 그 면에 겉면을 붙인다
        const a = THREE.MathUtils.degToRad(box.rotDeg), nx = -Math.sin(a), nz = Math.cos(a), off = box.d / 2 + 30
        const plusOut = isOutside(p, { x: box.cx + nx * off, y: box.cz + nz * off })
        const minusOut = isOutside(p, { x: box.cx - nx * off, y: box.cz - nz * off })
        if (plusOut !== minusOut) {
          const skinBox: SceneBox = { ...box, color: exterior.color }
          const et = textures ? exterior.tex ?? 'plain' : 'plain'
          const sm = matFor ? matFor(skinBox) : et !== 'plain' ? surfaceMaterial(et, true, exterior.color, { transparent: true, opacity: 1 }) : new THREE.MeshStandardMaterial({ color: exterior.color, roughness: 0.7, transparent: true, opacity: 1 })
          const skin = new THREE.Mesh(new THREE.PlaneGeometry(box.w, box.h), sm)
          if (!matFor && et !== 'plain') setSurfaceUV(skin.geometry, TEX_INFO[et].size, box.cx * Math.cos(a) + box.cz * Math.sin(a), box.cy, 0, !plusOut)
          skin.position.z = (plusOut ? 1 : -1) * (box.d / 2 + 0.3)
          if (!plusOut) skin.rotation.y = Math.PI
          skin.receiveShadow = true
          skin.userData.ref = mesh.userData.ref
          skin.userData.skin = true
          mesh.add(skin)
        }
      }
      // 방마다 다른 벽: 그 방에 닿는 벽 면에만 얇은 겉면을 붙인다 (한 벽이 여러 방에 닿으면 방마다 나눠서)
      if (!matFor && roomWalls.size && box.kind === 'wall') {
        const a = THREE.MathUtils.degToRad(box.rotDeg), along = box.cx * Math.cos(a) + box.cz * Math.sin(a)
        for (const side of [1, -1] as const) for (const run of wallSideRuns(p, box, side)) {
          const v = roomWalls.get(run.idx)
          if (!v) continue
          const len = run.s1 - run.s0, mid = (run.s0 + run.s1) / 2
          const tex = textures ? v.tex : 'plain'
          const sm = tex !== 'plain' ? surfaceMaterial(tex, true, v.color, { transparent: true, opacity: 1 }) : new THREE.MeshStandardMaterial({ color: v.color, roughness: 0.8, transparent: true, opacity: 1 })
          const skin = new THREE.Mesh(new THREE.PlaneGeometry(len, box.h), sm)
          if (tex !== 'plain') setSurfaceUV(skin.geometry, TEX_INFO[tex].size, along + mid, box.cy, 0, side < 0)
          skin.position.set(mid, 0, side * (box.d / 2 + 0.35))
          if (side < 0) skin.rotation.y = Math.PI
          skin.receiveShadow = true
          skin.userData.ref = mesh.userData.ref
          skin.userData.skin = true
          skin.userData.roomWall = run.idx
          mesh.add(skin)
        }
      }
      if (interactive) {
        const a = THREE.MathUtils.degToRad(box.rotDeg)
        const nx = -Math.sin(a), nz = Math.cos(a)
        fades.push({ mesh, wallId: parts[0], px: box.cx, pz: box.cz, nx, nz, inside: Math.sign((cx - box.cx) * nx + (cz - box.cz) * nz) || 1, faded: false })
        if (box.cy - box.h / 2 < 100) solids.push({ cx: box.cx, cz: box.cz, hw: box.w / 2, hd: box.d / 2, c: Math.cos(a), s: Math.sin(a) })
      }
    }
    target.add(mesh)
  }
  // 방마다 다른 바닥: 층 바닥 바로 위에 그 방 모양 판을 얹는다 (화면용만. 선화 내보내기는 층 바닥 그대로)
  if (!matFor) {
    let k = 0
    for (const [idx, rf] of roomFloorMap(p)) {
      const geo = rectsGeometry(roomRects(p, idx))
      if (!geo) continue
      const tex = textures ? rf.tex : 'plain'
      if (tex !== 'plain') setSurfaceUV(geo, TEX_INFO[tex].size)
      const m = new THREE.Mesh(geo, textures ? surfaceMaterial(rf.tex, false, rf.color) : new THREE.MeshStandardMaterial({ color: rf.color, roughness: 0.85 }))
      m.position.y = elev + 0.15 + (k++ % 5) * 0.03 // 옆 방 판과 겹치는 문턱에서 깜빡이지 않게 높이를 조금씩 다르게
      m.receiveShadow = true
      m.userData.ref = { kind: 'floor', id: 'floor' } satisfies Ref
      m.userData.roomFloor = idx
      target.add(m)
    }
  }
  if (models) {
    const mm = dressModels(groups, p, matFor && ((color) => matFor({ kind: 'furniture', id: 'model', color, cx: 0, cy: 0, cz: 0, w: 1, h: 1, d: 1, rotDeg: 0 })), models === 'high' && !matFor) // 고급 모양은 화면에서만 (도면·그림 내보내기는 보통 모양)
    return { meshes: [...meshes.filter((m) => m.visible), ...mm], furn, fades, solids, doors }
  }
  return { meshes, furn, fades, solids, doors }
}

// 바닥 네모들 → 위를 보는 판 하나 (y = 0, 세계 좌표 cm)
export function rectsGeometry(rects: Rect[]): THREE.BufferGeometry | null {
  if (!rects.length) return null
  const pos: number[] = [], nor: number[] = [], idx: number[] = []
  for (const r of rects) {
    const i = pos.length / 3
    pos.push(r.x0, 0, r.y0, r.x0, 0, r.y1, r.x1, 0, r.y1, r.x1, 0, r.y0)
    nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0)
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  return g
}

// 벽을 흐리게·투명하게 할 때 바깥 겉면도 같이 맞춘다
export function setWallOpacity(m: THREE.Mesh, op: number) {
  ;(m.material as THREE.MeshStandardMaterial).opacity = op
  for (const c of m.children) if (c.userData.skin) ((c as THREE.Mesh).material as THREE.MeshStandardMaterial).opacity = op
}
export function setWallTransparent(m: THREE.Mesh, on: boolean) {
  for (const o of [m, ...m.children.filter((c) => c.userData.skin)]) {
    const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial
    if (mat.transparent === on) continue
    mat.transparent = on; mat.depthWrite = true; mat.needsUpdate = true
  }
}

