// 내보내기: 이미지·가구 스프라이트·3D 파일. 편집 장면을 건드리지 않고 전용 장면을 새로 만든다
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import type { Plan } from '../../Plan.ts'
import * as P from '../../Plan.ts'
import type { SceneBox } from '../../geometry.ts'
import { buildBoxesV2, cutawayWalls, furnitureBoxesV2, type FurnitureV2 } from '../scene2.ts'
import { PRESETS, makeCamera, type OutFormat, type SizeName, type VCamera } from '../camera.ts'
import * as PR from '../project.ts'
import { alphaBounds, asciiName, fileName, mtlText, outputSize, tiles, TILE_MAX } from '../exportJob.ts'
import { CAMERA_ENABLED } from './config.ts'
import type { OrthoView } from '../drawings.ts'
import { renderDrawingTab } from './drawingExport.ts'
import { check, esc, modal, opt } from './dom.ts'
import { FORMAT_NAME, fname } from './labels.ts'
import { addLights, aimSun, disposeGroup, threeCam } from './threeUtil.ts'
import { addBoxes } from './sceneBoxes.ts'
import { bakedModelMeshes } from './models.ts'
import { dlLink, kb, toBlob, zipBlob } from './files.ts'
import type { Sel } from './types.ts'

// 앱 상태는 직접 들고 있지 않고, 필요할 때 main.ts가 넘겨준 함수로 읽는다
export type ExportCtx = {
  project: () => PR.Project
  plan: () => Plan
  sel: () => Sel
  camById: (id: string) => VCamera | undefined
  floorName: (id: string) => string
  grabCurrentView: (c: VCamera) => void
  models: () => boolean // 화면에서 '모델로 보기'가 켜져 있으면 내보내기도 모델로
}
let ctx: ExportCtx
export function initExport(c: ExportCtx) { ctx = c }

let expRenderer: THREE.WebGLRenderer | null = null
export function exportRenderer() {
  if (!expRenderer) {
    expRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    expRenderer.setPixelRatio(1)
    expRenderer.shadowMap.enabled = true
    expRenderer.shadowMap.type = THREE.PCFSoftShadowMap
  }
  return expRenderer
}
// flat: 그림자 없이 고른 빛 (도면·전개도처럼 면마다 밝기가 크게 다르지 않게)
export type ImgOpts = { format: OutFormat; transparent: boolean; onlyFurniture?: string; flat?: boolean }
const LINE_COLOR = 0x1d2120
export const BG = { png: '#eef0ec', jpg: '#eef0ec', line: '#ffffff', colorline: '#f6f4ef' } as const

// 내보내기 전용 장면: 도우미·격자 없음, 숨김·제외 가구 없음, 카메라 쪽 벽 잘라내기
function buildExportScene(c: VCamera, o: ImgOpts) {
  const fl = ctx.project().floors.find((f) => f.id === c.floorId) ?? PR.currentFloor(ctx.project())
  const hide = c.cutaway === 'auto' ? cutawayWalls(fl.plan, { x: c.pos.x, y: c.pos.y }) : new Set<string>()
  const boxes = buildBoxesV2(fl.plan, o.onlyFurniture ? { onlyFurniture: o.onlyFurniture } : { forExport: true, hideWalls: hide })
  const made = makeExportScene(o, P.planBounds(fl.plan), 0, (g, matFor) => addBoxes(g, fl.plan, boxes, 0, false, matFor, { color: PR.exteriorColor(ctx.project()) }, ctx.models()).meshes)
  return { ...made, floor: fl }
}

// 내보내기 장면 틀: 배경·빛·재질(형식별)·선화 모서리. fill이 그룹에 메시를 넣고, 선을 그을 메시 목록을 돌려준다
export type MatFor = (b: SceneBox) => THREE.Material
export function makeExportScene(o: ImgOpts, sunB: { x0: number; y0: number; x1: number; y1: number }, top: number, fill: (g: THREE.Group, matFor: MatFor) => THREE.Mesh[]) {
  const s = new THREE.Scene()
  s.background = o.transparent ? null : new THREE.Color(BG[o.format])
  const lit = addLights(s)
  aimSun(lit, sunB, top)
  lit.castShadow = o.format !== 'line' && !o.flat
  if (o.flat) { lit.intensity = 0.7; s.add(new THREE.AmbientLight(0xffffff, 1.3)) }
  const lines = o.format === 'line' || o.format === 'colorline'
  const mats = new Map<string, THREE.Material>()
  const matFor = (b: SceneBox): THREE.Material => {
    const glass = (b.opacity ?? 1) < 1
    const key = `${o.format === 'line' ? 'white' : b.color}|${glass}`
    let m = mats.get(key)
    if (!m) {
      m = o.format === 'line'
        ? new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: glass, opacity: glass ? 0.25 : 1 })
        : new THREE.MeshStandardMaterial({ color: b.color, roughness: glass ? 0.1 : 0.75, transparent: glass, opacity: b.opacity ?? 1, flatShading: o.format === 'colorline' })
      if (lines) { m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 1 }
      mats.set(key, m)
    }
    return m
  }
  const g = new THREE.Group()
  const meshes = fill(g, matFor)
  s.add(g)
  const lineMats: LineMaterial[] = []
  if (lines) {
    s.updateMatrixWorld(true)
    const lm = new LineMaterial({ color: LINE_COLOR, linewidth: 1.5 })
    lineMats.push(lm)
    const pos: number[] = []
    const v = new THREE.Vector3()
    for (const m of meshes) {
      const eg = new THREE.EdgesGeometry(m.geometry, 30)
      const a = eg.attributes.position
      for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld); pos.push(v.x, v.y, v.z) }
      eg.dispose()
    }
    const geo = new LineSegmentsGeometry()
    geo.setPositions(pos)
    s.add(new LineSegments2(geo, lm))
  }
  return { scene: s, lineMats, group: g }
}

// 카메라 하나로 장면을 그려 캔버스로 (큰 그림은 조각으로 나눠 그린다)
export async function drawScene(s: THREE.Scene, lineMats: LineMaterial[], cam: THREE.PerspectiveCamera | THREE.OrthographicCamera, w: number, h: number, onProgress?: (r: number) => void): Promise<HTMLCanvasElement> {
  const r = exportRenderer()
  const out = document.createElement('canvas')
  out.width = w; out.height = h
  const c2 = out.getContext('2d') as CanvasRenderingContext2D
  const maxTex = Math.min(TILE_MAX, r.capabilities.maxTextureSize || TILE_MAX)
  const ts = tiles(w, h, maxTex)
  const lw = Math.max(1, 1.5 * (Math.max(w, h) / 1920))
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i]
    r.setSize(t.w, t.h, false)
    r.setClearColor(0x000000, 0)
    for (const lm of lineMats) { lm.linewidth = lw; lm.resolution.set(t.w, t.h) }
    cam.setViewOffset(w, h, t.x, t.y, t.w, t.h)
    cam.updateProjectionMatrix()
    r.render(s, cam)
    c2.drawImage(r.domElement, t.x, t.y)
    onProgress?.((i + 1) / ts.length)
    await new Promise((res) => setTimeout(res, 0))
  }
  cam.clearViewOffset()
  return out
}
// 도면용 직교 카메라 (drawings.ts의 OrthoView)
export function orthoCam(v: OrthoView): THREE.OrthographicCamera {
  const cam = new THREE.OrthographicCamera(-v.width / 2, v.width / 2, v.height / 2, -v.height / 2, v.near, v.far)
  cam.up.set(...v.up)
  cam.position.set(...v.pos)
  cam.lookAt(...v.target)
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld(true)
  return cam
}

// 큰 이미지는 2048px 이하 조각으로 그려서 이어 붙인다. 선 굵기는 긴 변 1920 기준 1.5px에 비례
export async function renderImage(c: VCamera, o: ImgOpts, w: number, h: number, onProgress?: (r: number) => void): Promise<HTMLCanvasElement> {
  const { scene: s, lineMats } = buildExportScene(c, o)
  const out = await drawScene(s, lineMats, threeCam(c, 0, w / h), w, h, onProgress)
  disposeGroup(s)
  return o.format === 'jpg' ? flatten(out) : out
}
// JPG는 투명이 없으니 배경을 깔아 준다
export function flatten(cv: HTMLCanvasElement, bg: string = BG.jpg): HTMLCanvasElement {
  const flat = document.createElement('canvas'); flat.width = cv.width; flat.height = cv.height
  const fc = flat.getContext('2d') as CanvasRenderingContext2D
  fc.fillStyle = bg; fc.fillRect(0, 0, cv.width, cv.height); fc.drawImage(cv, 0, 0)
  return flat
}
const ASSET_README = 'Archi Build 3D export\nunits: 1 = 1 m, Y up, right-handed\nfront of furniture: +Z\nsingle item: origin at bottom center\n'

// 가구 하나 스프라이트: 그 가구만, 일러스트 2:1 카메라로 맞춘 뒤 투명 여백을 잘라낸다
export async function renderSprite(fid: string, format: OutFormat): Promise<HTMLCanvasElement | null> {
  const f = ctx.plan().furniture.find((q) => q.id === fid)
  if (!f) return null
  const ex = Math.max(f.w, f.d) / 2 + 10
  const room = { x0: f.x - ex, x1: f.x + ex, y0: f.y - ex, y1: f.y + ex }
  const cam = makeCamera('illust', 'sprite', 'sprite', ctx.project().currentFloorId, room, '1:1', f.h + 5)
  cam.cutaway = 'none'
  const S = 512
  const cv = await renderImage(cam, { format, transparent: true, onlyFurniture: fid }, S, S)
  const data = (cv.getContext('2d') as CanvasRenderingContext2D).getImageData(0, 0, S, S).data
  const bb = alphaBounds(data, S, S, 8)
  if (!bb) return null
  const out = document.createElement('canvas'); out.width = bb.w; out.height = bb.h
  ;(out.getContext('2d') as CanvasRenderingContext2D).drawImage(cv, bb.x, bb.y, bb.w, bb.h, 0, 0, bb.w, bb.h)
  return out
}

// 3D 에셋: m 단위, Y가 위. scope: 프로젝트 전체 / 이 층 / 고른 가구(바닥 가운데 원점, 회전 0)
// 모델이 있는 가구(모델로 보기 켬)는 상자 대신 모델 메시를 넣는다. count: 상자 수, models: 모델로 넣은 가구 수
export function buildAsset(scope: 'project' | 'floor' | 'item', ascii: boolean): { root: THREE.Group; count: number; models: number; size: THREE.Vector3 } | null {
  const rootG = new THREE.Group()
  rootG.name = ascii ? asciiName(ctx.project().name) || 'skela' : ctx.project().name
  const mats = new Map<string, THREE.MeshStandardMaterial>()
  const matFor = (b: SceneBox) => {
    const op = b.opacity ?? 1
    const key = `${b.color}|${op}`
    let m = mats.get(key)
    if (!m) { m = new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.75, transparent: op < 1, opacity: op }); m.name = `m_${b.color.replace('#', '')}${op < 1 ? '_glass' : ''}`; mats.set(key, m) }
    return m
  }
  let count = 0, models = 0
  const useModels = ctx.models()
  const modelMat = (color: string) => matFor({ kind: 'furniture', id: 'model', color, cx: 0, cy: 0, cz: 0, w: 1, h: 1, d: 1, rotDeg: 0 })
  // 모델 메시를 묶음에 넣는다. 이름: 묶음 이름 + 번호
  const addModel = (parent: THREE.Group, f: FurnitureV2, at: THREE.Vector3, rotDeg: number, floorTo0 = false): boolean => {
    const ms = useModels ? bakedModelMeshes(f, modelMat) : null
    if (!ms) return false
    let dy = 0
    if (floorTo0) { const bb = new THREE.Box3(); for (const m of ms) { m.geometry.computeBoundingBox(); bb.union(m.geometry.boundingBox!) }; dy = -bb.min.y }
    ms.forEach((m, i) => {
      m.position.set(at.x, at.y + dy, at.z)
      m.rotation.y = -THREE.MathUtils.degToRad(rotDeg)
      m.name = ascii ? asciiName(`${f.id}_${f.type}_model${i + 1}`) : `${f.id}:model${i + 1}`
      parent.add(m)
    })
    models++
    return true
  }
  const addMesh = (parent: THREE.Object3D, b: SceneBox, dx = 0, dy = 0, dz = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w / 100, b.h / 100, b.d / 100), matFor(b))
    mesh.position.set((b.cx + dx) / 100, (b.cy + dy) / 100, (b.cz + dz) / 100)
    mesh.rotation.y = -THREE.MathUtils.degToRad(b.rotDeg)
    mesh.name = ascii ? asciiName(b.id.replace(/:/g, '_')) : b.id
    parent.add(mesh)
    count++
  }
  if (scope === 'item') {
    if (ctx.sel()?.kind !== 'furniture') return null
    const f = ctx.plan().furniture.find((q) => q.id === ctx.sel()!.id) as FurnitureV2 | undefined
    if (!f) return null
    const at0 = { ...f, x: 0, y: 0, rot: 0 }
    const raw = furnitureBoxesV2(at0, true)
    const minY = Math.min(...raw.map((b) => b.cy - b.h / 2)) // 원래 크기 기준 바닥
    const g = new THREE.Group()
    g.name = ascii ? asciiName(`${f.id}_${f.type}`) : `${fname(f)} (${f.id})`
    if (!addModel(g, at0, new THREE.Vector3(), 0, true)) for (const b of furnitureBoxesV2(at0)) addMesh(g, b, 0, -minY, 0)
    rootG.add(g)
  } else {
    const floors = scope === 'project' ? ctx.project().floors : [PR.currentFloor(ctx.project())]
    for (const fl of floors) {
      const elev = scope === 'project' ? PR.floorElevation(ctx.project(), fl.id) : 0
      const fg = new THREE.Group(); fg.name = ascii ? asciiName(fl.id) : fl.name
      const parts: Record<string, THREE.Group> = {}
      const part = (k: string, label: string) => (parts[k] ??= Object.assign(new THREE.Group(), { name: ascii ? k : label }))
      for (const b of buildBoxesV2(fl.plan, { forExport: true })) {
        if (b.kind === 'furniture') {
          const fid = b.id.split(':')[0]
          const f = fl.plan.furniture.find((q) => q.id === fid) as FurnitureV2
          const pg = part('furniture', '가구')
          let ig = pg.getObjectByName(ascii ? asciiName(`${fid}_${f.type}`) : `${fname(f)} (${fid})`) as THREE.Group | undefined
          if (!ig) {
            ig = new THREE.Group(); ig.name = ascii ? asciiName(`${fid}_${f.type}`) : `${fname(f)} (${fid})`; pg.add(ig)
            if (addModel(ig, f, new THREE.Vector3(f.x / 100, elev / 100, f.y / 100), f.rot)) ig.userData.model = true
          }
          if (!ig.userData.model) addMesh(ig, b, 0, elev, 0)
        } else addMesh(part(b.kind === 'wall' ? 'walls' : b.kind === 'floor' ? 'floor' : 'openings', b.kind === 'wall' ? '벽' : b.kind === 'floor' ? '바닥' : '문·창문'), b, 0, elev, 0)
      }
      Object.values(parts).forEach((p) => fg.add(p))
      rootG.add(fg)
    }
  }
  const size = new THREE.Box3().setFromObject(rootG).getSize(new THREE.Vector3())
  return { root: rootG, count, models, size }
}

export type ExportTab = 'image' | 'sprite' | '3d' | 'drawing'
export function openExport(tab: ExportTab, camId?: string) {
  const firstCam = CAMERA_ENABLED ? camId ?? (ctx.sel()?.kind === 'camera' ? ctx.sel()!.id : ctx.project().cameras[0]?.id) : undefined
  const { el, close } = modal(`<h3>내보내기</h3>
    <div class="rs-tabs" role="tablist">
      <button role="tab" data-tab="image">이미지</button><button role="tab" data-tab="sprite">가구 스프라이트</button><button role="tab" data-tab="3d">3D 파일</button><button role="tab" data-tab="drawing">도면 (입면·조감도)</button>
    </div>
    <div class="rs-exp" id="x-body"></div>
    <div class="rs-progress" id="x-prog" hidden><i></i></div>
    <div class="rs-result" id="x-out"></div>
    <p class="rs-note">저장 버튼을 누르면 저장 확인 창이 떠요. 3D 파일은 ZIP으로 묶어서 저장해요.</p>
    <div class="rs-row"><span class="rs-spacer"></span><button class="rs-btn" id="x-close">닫기</button></div>`)
  el.querySelector('#x-close')?.addEventListener('click', close)
  const body = el.querySelector('#x-body') as HTMLElement
  const out = el.querySelector('#x-out') as HTMLElement
  const prog = el.querySelector('#x-prog') as HTMLElement
  const bar = prog.querySelector('i') as HTMLElement
  const setProg = (r: number | null) => { prog.hidden = r === null; bar.style.width = `${Math.round((r ?? 0) * 100)}%` }
  let busy = false
  const run = async (fn: () => Promise<void>) => {
    if (busy) return
    busy = true; out.innerHTML = ''; setProg(0)
    try { await fn() } catch (e) { console.error(e); out.innerHTML = `<p class="rs-err">${esc((e as Error).message || '내보내기에 실패했어요.')}</p>` }
    busy = false; setProg(null)
  }
  const show = (t: ExportTab) => {
    el.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === t)))
    out.innerHTML = ''
    if (t === 'drawing') { renderDrawingTab({ body, out, run, setProg }); return }
    if (t === 'image') {
      const c = ctx.camById(firstCam ?? '')
      body.innerHTML = `<div class="rs-fields">
        <div class="rs-field"><label for="x-cam">카메라</label><select id="x-cam">${CAMERA_ENABLED ? ctx.project().cameras.map((q) => opt(q.id, `${q.name} (${ctx.floorName(q.floorId)})`, firstCam ?? '')).join('') : ''}${opt('__view', '지금 3D 화면 시점', CAMERA_ENABLED && ctx.project().cameras.length ? '' : '__view')}</select></div>
        <div class="rs-field"><label for="x-fmt">형식</label><select id="x-fmt">${(Object.keys(FORMAT_NAME) as OutFormat[]).map((f) => opt(f, FORMAT_NAME[f], c?.output.format ?? 'png')).join('')}</select></div>
        <div class="rs-field"><label for="x-size">크기</label><select id="x-size">${(['HD', 'FHD', 'QHD', '4K'] as SizeName[]).map((s) => opt(s, s, c?.output.size ?? 'FHD')).join('')}</select></div>
        <div class="rs-field">${check('x-trans', '투명 배경', !!c?.output.transparent)}</div>
      </div><div class="rs-row"><button class="rs-btn primary" id="x-go">이미지 만들기</button></div>`
      const syncFromCam = () => {
        const q = ctx.camById((body.querySelector('#x-cam') as HTMLSelectElement).value)
        if (!q) return
        ;(body.querySelector('#x-fmt') as HTMLSelectElement).value = q.output.format
        ;(body.querySelector('#x-size') as HTMLSelectElement).value = q.output.size
        ;(body.querySelector('#x-trans') as HTMLInputElement).checked = q.output.transparent
      }
      body.querySelector('#x-cam')?.addEventListener('change', syncFromCam)
      body.querySelector('#x-fmt')?.addEventListener('change', () => { const j = (body.querySelector('#x-fmt') as HTMLSelectElement).value === 'jpg'; const tr = body.querySelector('#x-trans') as HTMLInputElement; tr.disabled = j; if (j) tr.checked = false })
      body.querySelector('#x-go')?.addEventListener('click', () => run(async () => {
        const cid = (body.querySelector('#x-cam') as HTMLSelectElement).value
        let cam = ctx.camById(cid)
        if (!cam) { cam = makeCamera('interior', 'view', '지금 화면', ctx.project().currentFloorId, P.planBounds(ctx.plan()), '16:9'); ctx.grabCurrentView(cam) }
        const format = (body.querySelector('#x-fmt') as HTMLSelectElement).value as OutFormat
        const transparent = format !== 'jpg' && (body.querySelector('#x-trans') as HTMLInputElement).checked
        const size = (body.querySelector('#x-size') as HTMLSelectElement).value as SizeName
        const { w, h } = outputSize(size, cam.aspect)
        const cv = await renderImage(cam, { format, transparent }, w, h, setProg)
        const blob = await toBlob(cv, format === 'jpg' ? 'image/jpeg' : 'image/png')
        const name = fileName([ctx.project().name, ctx.floorName(cam.floorId), cam.name, `${w}x${h}`], format === 'jpg' ? 'jpg' : 'png')
        const img = document.createElement('img'); img.src = URL.createObjectURL(blob); img.dataset.blob = '1'; img.alt = name
        const dl = document.createElement('div'); dl.className = 'rs-dl'; dl.append(dlLink(blob, name))
        const info = document.createElement('p'); info.className = 'rs-note'; info.textContent = `${w}×${h}px · ${FORMAT_NAME[format]}${transparent ? ' · 투명' : ''} · ${PRESETS[cam.preset].label}`
        out.replaceChildren(img, info, dl)
      }))
    } else if (t === 'sprite') {
      const one = ctx.sel()?.kind === 'furniture'
      body.innerHTML = `<div class="rs-fields">
        <div class="rs-field"><label for="x-scope">대상</label><select id="x-scope">${one ? opt('one', '고른 가구', 'one') : ''}${opt('floor', `${ctx.floorName(ctx.project().currentFloorId)} 모든 가구`, one ? 'one' : 'floor')}</select></div>
        <div class="rs-field"><label for="x-sfmt">모양</label><select id="x-sfmt">${opt('colorline', '컬러 + 선화', 'colorline')}${opt('png', '컬러', '')}${opt('line', '선화', '')}</select></div>
      </div><p class="rs-note">게임 에셋에 많이 쓰는 2:1 각도로, 가구마다 투명 배경 PNG를 만들고 빈 곳을 잘라내요.</p>
      <div class="rs-row"><button class="rs-btn primary" id="x-go">스프라이트 만들기</button></div>`
      body.querySelector('#x-go')?.addEventListener('click', () => run(async () => {
        const scope = (body.querySelector('#x-scope') as HTMLSelectElement).value
        const format = (body.querySelector('#x-sfmt') as HTMLSelectElement).value as OutFormat
        const list = (scope === 'one' && ctx.sel()?.kind === 'furniture' ? ctx.plan().furniture.filter((f) => f.id === ctx.sel()!.id) : (ctx.plan().furniture as FurnitureV2[]).filter((f) => f.exportable !== false && f.visible !== false))
        const gal = document.createElement('div'); gal.className = 'rs-gallery'
        out.replaceChildren(gal)
        const made: { name: string; blob: Blob }[] = []
        for (let i = 0; i < list.length; i++) {
          const f = list[i] as FurnitureV2
          const cv = await renderSprite(f.id, format)
          setProg((i + 1) / list.length)
          if (!cv) continue
          const blob = await toBlob(cv, 'image/png')
          const name = fileName([ctx.project().name, fname(f), f.id], 'png')
          made.push({ name, blob })
          const fig = document.createElement('figure')
          const img = document.createElement('img'); img.src = URL.createObjectURL(blob); img.dataset.blob = '1'; img.alt = name
          const cap = document.createElement('figcaption'); cap.textContent = `${fname(f)} · ${cv.width}×${cv.height}`
          fig.append(img, cap, dlLink(blob, name, '저장'))
          gal.append(fig)
        }
        if (!gal.children.length) { out.innerHTML = '<p class="rs-note">내보낼 가구가 없어요.</p>'; return }
        if (made.length > 1) {
          const z = await zipBlob(made)
          const row = document.createElement('div'); row.className = 'rs-dl'
          row.append(dlLink(z, fileName([ctx.project().name, ctx.floorName(ctx.project().currentFloorId), 'sprites'], 'zip'), `스프라이트 ${made.length}장 ZIP으로 저장 (${kb(z.size)})`))
          out.prepend(row)
        }
      }))
    } else {
      const one = ctx.sel()?.kind === 'furniture'
      body.innerHTML = `<div class="rs-fields">
        <div class="rs-field"><label for="x-3fmt">형식</label><select id="x-3fmt">${opt('glb', 'GLB (Blender·Godot·웹)', 'glb')}${opt('obj', 'OBJ + MTL', '')}</select></div>
        <div class="rs-field"><label for="x-3scope">범위</label><select id="x-3scope">${opt('project', '프로젝트 전체 (층을 쌓아서)', one ? '' : 'project')}${opt('floor', `${ctx.floorName(ctx.project().currentFloorId)}만 (바닥 높이 0)`, '')}${one ? opt('item', '고른 가구 (바닥 가운데 원점)', 'item') : ''}</select></div>
      </div><p class="rs-note">1 = 1m, Y가 위, 오른손 좌표계. 가구 앞면은 +Z예요. 내보내기 제외·숨김 가구는 빠져요.</p>
      <div class="rs-row"><button class="rs-btn primary" id="x-go">3D 파일 만들기</button></div>`
      body.querySelector('#x-go')?.addEventListener('click', () => run(async () => {
        const fmt = (body.querySelector('#x-3fmt') as HTMLSelectElement).value
        const scope = (body.querySelector('#x-3scope') as HTMLSelectElement).value as 'project' | 'floor' | 'item'
        const asset = buildAsset(scope, fmt === 'obj')
        if (!asset) throw new Error('먼저 가구를 하나 골라주세요.')
        const base = fileName([ctx.project().name, scope === 'project' ? '전체' : scope === 'floor' ? ctx.floorName(ctx.project().currentFloorId) : 'item'], 'x').replace(/\.x$/, '')
        const dl = document.createElement('div'); dl.className = 'rs-dl'
        if (fmt === 'glb') {
          const buf = await new GLTFExporter().parseAsync(asset.root, { binary: true }) as ArrayBuffer
          const z = await zipBlob([{ name: `${base}.glb`, blob: new Blob([buf]) }, { name: 'README.txt', blob: ASSET_README }])
          dl.append(dlLink(z, `${base}_glb.zip`, `저장 · ${base}.glb (ZIP, ${kb(z.size)})`))
        } else {
          const objBase = `skela_${scope}_${asciiName(base) || 'room'}`.replace(/_+$/, '')
          const mtlName = `${objBase}.mtl`
          const mats: { name: string; color: string; opacity?: number }[] = []
          asset.root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.name) mats.push({ name: m.name, color: `#${m.color.getHexString()}`, opacity: m.opacity }) })
          const objText = `# Archi Build · 1 unit = 1 m · Y up\nmtllib ${mtlName}\n` + new OBJExporter().parse(asset.root)
          const z = await zipBlob([{ name: `${objBase}.obj`, blob: objText }, { name: mtlName, blob: mtlText(mats) }, { name: 'README.txt', blob: ASSET_README }])
          dl.append(dlLink(z, `${objBase}_obj.zip`, `저장 · ${objBase}.obj + .mtl (ZIP, ${kb(z.size)})`))
        }
        setProg(1)
        const info = document.createElement('p'); info.className = 'rs-note'
        info.textContent = `${asset.models ? `모델 가구 ${asset.models}개 · ` : ''}상자 ${asset.count}개 · 크기 ${asset.size.x.toFixed(2)} × ${asset.size.y.toFixed(2)} × ${asset.size.z.toFixed(2)} m (가로 × 높이 × 세로)`
        out.replaceChildren(info, dl)
        disposeGroup(asset.root)
      }))
    }
  }
  el.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => show(b.dataset.tab as ExportTab)))
  show(tab)
}
