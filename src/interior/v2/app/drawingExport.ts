// 도면 내보내기: 사방 입면도(정면·우측면·배면·좌측면)와 조감도.
// 건물 전체(모든 층 + 지붕)를 한 장면에 쌓아서 찍는다. 단면 자르기를 켜 두었으면 같은 자리를 잘라서 찍을 수 있다(단면도)
import * as THREE from 'three'
import * as P from '../../Plan.ts'
import { buildBoxesV2 } from '../scene2.ts'
import * as PR from '../project.ts'
import { wallsToFloorGap } from '../house.ts'
import { SIDES, SIDE_LABEL, SECTION_LABEL, aerialView, elevationView, sectionPlane, type Side } from '../drawings.ts'
import { fileName } from '../exportJob.ts'
import type { OutFormat } from '../camera.ts'
import { S } from './state.ts'
import { addBoxes } from './sceneBoxes.ts'
import { buildRoof } from './roofMesh.ts'
import { disposeGroup } from './threeUtil.ts'
import { check, opt } from './dom.ts'
import { dlLink, kb, toBlob, zipBlob } from './files.ts'
import { drawScene, exportRenderer, flatten, makeExportScene, orthoCam } from './exporter.ts'
import { addCaps, projectTop, sectionTop } from './section.ts'
import { cadDocument, levelMarks, mmText, wallsBounds, type CadTheme } from '../cad.ts'
import { viewBounds } from './view.ts'
import { modelsOn } from './models.ts'

type TabCtx = { body: HTMLElement; out: HTMLElement; run: (fn: () => Promise<void>) => void; setProg: (r: number | null) => void }
type Shot = Side | 'aerial'
export const SHOT_LABEL: Record<Shot, string> = { ...SIDE_LABEL, aerial: '조감도' }

export function projectBounds(p: PR.Project) {
  const all = p.floors.map((f) => P.planBounds(f.plan))
  return { x0: Math.min(...all.map((b) => b.x0)), y0: Math.min(...all.map((b) => b.y0)), x1: Math.max(...all.map((b) => b.x1)), y1: Math.max(...all.map((b) => b.y1)) }
}

// 지금 화면의 단면 자르기를 건물 전체 좌표로 (층 하나만 보는 중이면 그 층 높이만큼 올린다)
export function exportSectionPlane(): THREE.Plane | null {
  const pl = S.section.mode === 'off' ? null : sectionPlane(S.section, viewBounds(), sectionTop())
  if (!pl) return null
  const plane = new THREE.Plane(new THREE.Vector3(...pl.normal), pl.constant)
  if (!S.stack) plane.translate(new THREE.Vector3(0, PR.floorElevation(S.project, S.project.currentFloorId), 0))
  return plane
}

// 건물 전체 장면. ground: 입면도는 땅 선, 조감도는 잔디 바닥
export function buildingScene(p: PR.Project, format: OutFormat, transparent: boolean, ground: 'line' | 'lawn') {
  const b = projectBounds(p), top = projectTop(p)
  const span = Math.max(b.x1 - b.x0, b.y1 - b.y0)
  const lineish = format === 'line' || format === 'colorline'
  return makeExportScene({ format, transparent }, b, top, (g, matFor) => {
    const meshes: THREE.Mesh[] = []
    for (const f of p.floors) {
      const pl = wallsToFloorGap(f.plan, p.floorGap)
      meshes.push(...addBoxes(g, pl, buildBoxesV2(pl, { forExport: true }), PR.floorElevation(p, f.id), false, matFor, { color: PR.exteriorColor(p) }, modelsOn(S.detail)).meshes)
    }
    const rf = buildRoof(p)
    if (rf) {
      rf.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        if (format === 'line') m.material = Object.assign(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
        else if (lineish) Object.assign(m.material as THREE.Material, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
        meshes.push(m)
      })
      g.add(rf)
    }
    const cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2
    if (ground === 'line') {
      // 땅 선: 건물보다 넓고 아주 얇은 판. 윗면 모서리가 그림을 가로지르는 땅 선이 된다
      const gm = new THREE.Mesh(new THREE.BoxGeometry(span * 3, 1.5, span * 3), matFor({ kind: 'floor', id: 'ground', cx, cy: -3, cz, w: 1, h: 1, d: 1, rotDeg: 0, color: '#c9d1c4' }))
      gm.position.set(cx, -3.75, cz)
      g.add(gm)
      if (lineish) meshes.push(gm)
    } else {
      const gm = new THREE.Mesh(new THREE.PlaneGeometry(span * 40, span * 40), new THREE.MeshStandardMaterial({ color: 0xb7c2ad, roughness: 1 }))
      gm.rotation.x = -Math.PI / 2
      gm.position.set(cx, -3, cz)
      gm.receiveShadow = true
      g.add(gm)
    }
    g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && format !== 'line') { m.castShadow = true; m.receiveShadow = true } })
    return meshes
  })
}

// 그림 왼쪽 아래에 이름표
function drawLabel(cv: HTMLCanvasElement, text: string, dark = false) {
  const c = cv.getContext('2d') as CanvasRenderingContext2D
  const fs = Math.max(14, Math.round(Math.min(cv.width, cv.height) * 0.035))
  // 왼쪽 위 (아래쪽은 땅 선이 지나간다)
  c.font = `600 ${fs}px "Pretendard", "Noto Sans KR", system-ui, sans-serif`
  const pad = fs * 0.5, tw = c.measureText(text).width
  c.fillStyle = dark ? 'rgba(29,35,42,0.9)' : 'rgba(255,255,255,0.85)'
  c.fillRect(fs * 0.6, fs * 0.6, tw + pad * 2, fs * 1.6)
  c.fillStyle = dark ? '#f4f4f4' : '#1d2120'
  c.textBaseline = 'middle'; c.textAlign = 'left'
  c.fillText(text, fs * 0.6 + pad, fs * 1.4)
}

// 한 장 그리기. long: 긴 변 px
export async function renderShot(p: PR.Project, shot: Shot, format: OutFormat, transparent: boolean, long: number, cut: THREE.Plane | null, onProgress?: (r: number) => void, margin = 0.06): Promise<HTMLCanvasElement> {
  const b = projectBounds(p), top = projectTop(p)
  const aerial = shot === 'aerial'
  const fmt: OutFormat = aerial ? 'png' : format
  const made = buildingScene(p, fmt, aerial ? false : transparent, aerial ? 'lawn' : 'line')
  if (cut) addCaps(made.group)
  let cam: THREE.Camera & (THREE.PerspectiveCamera | THREE.OrthographicCamera), w: number, h: number
  if (aerial) {
    w = long; h = Math.round(long * 9 / 16)
    const v = aerialView(b, top, w / h)
    const pc = new THREE.PerspectiveCamera(35, w / h, 10, 60000)
    pc.position.set(...v.pos); pc.lookAt(...v.target); pc.updateProjectionMatrix(); pc.updateMatrixWorld(true)
    cam = pc
  } else {
    const v = elevationView(shot, b, top, margin)
    const ar = v.width / v.height
    w = ar >= 1 ? long : Math.round(long * ar); h = ar >= 1 ? Math.round(long / ar) : long
    cam = orthoCam(v)
  }
  const r = exportRenderer()
  r.clippingPlanes = cut ? [cut] : []
  try {
    const cv = await drawScene(made.scene, made.lineMats, cam, w, h, onProgress)
    return fmt === 'jpg' ? flatten(cv) : cv
  } finally {
    r.clippingPlanes = []
    disposeGroup(made.scene)
  }
}

/* ───── CAD 모양 ───── */
const CAD_MARGIN = 0.17 // 치수 넣을 여백
// 여러 층 벽 전체 테두리
function buildingWalls(p: PR.Project) {
  const all = p.floors.map((f) => wallsBounds(f.plan)).filter((q): q is NonNullable<typeof q> => !!q)
  if (!all.length) return projectBounds(p)
  return { x0: Math.min(...all.map((q) => q.x0)), y0: Math.min(...all.map((q) => q.y0)), x1: Math.max(...all.map((q) => q.x1)), y1: Math.max(...all.map((q) => q.y1)) }
}
// 선화 입면도를 CAD처럼: 어두운 바탕에 흰 선 + 초록 높이 표시·치수
export function cadElevation(cv: HTMLCanvasElement, p: PR.Project, side: Side): HTMLCanvasElement {
  const W = cv.width, H = cv.height
  const c = cv.getContext('2d') as CanvasRenderingContext2D
  const img = c.getImageData(0, 0, W, H), d = img.data
  const bg = [29, 35, 42], fg = [244, 244, 244]
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] / 255
    const ink = Math.min(1, 1.8 * a * (1 - (d[i] + d[i + 1] + d[i + 2]) / 765)) // 얇은 선도 또렷하게
    d[i] = bg[0] + (fg[0] - bg[0]) * ink; d[i + 1] = bg[1] + (fg[1] - bg[1]) * ink; d[i + 2] = bg[2] + (fg[2] - bg[2]) * ink; d[i + 3] = 255
  }
  c.putImageData(img, 0, 0)
  const cam = orthoCam(elevationView(side, projectBounds(p), projectTop(p), CAD_MARGIN))
  const px = (x: number, y: number, z: number) => { const v = new THREE.Vector3(x, y, z).project(cam); return { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H } }
  const wb = buildingWalls(p), cx = (wb.x0 + wb.x1) / 2, cz = (wb.y0 + wb.y1) / 2
  const xs = [px(wb.x0, 0, wb.y0).x, px(wb.x1, 0, wb.y1).x, px(wb.x0, 0, wb.y1).x, px(wb.x1, 0, wb.y0).x]
  const L = Math.min(...xs), R = Math.max(...xs), Y0 = px(cx, 0, cz).y
  const fs = Math.max(11, Math.round(Math.min(W, H) * 0.021)), green = '#41e06f'
  c.strokeStyle = green; c.fillStyle = green; c.lineWidth = Math.max(1, fs / 12)
  c.font = `${fs}px "Pretendard", "Noto Sans KR", system-ui, sans-serif`
  const line = (x1: number, y1: number, x2: number, y2: number) => { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke() }
  const tick = (x: number, y: number) => line(x - fs * 0.35, y + fs * 0.35, x + fs * 0.35, y - fs * 0.35)
  const levels = levelMarks(p.floors.length, p.floorGap, projectTop(p))
  // 오른쪽: 높이 표시 (▽ + 글자)
  const lx = R + fs * 1.2
  for (const lv of levels) {
    const y = px(cx, lv.h, cz).y
    c.setLineDash([fs * 0.5, fs * 0.3]); line(R + fs * 0.3, y, lx + fs * 6.5, y); c.setLineDash([])
    c.beginPath(); c.moveTo(lx, y); c.lineTo(lx - fs * 0.45, y - fs * 0.7); c.lineTo(lx + fs * 0.45, y - fs * 0.7); c.closePath(); c.fill()
    c.textBaseline = 'bottom'; c.textAlign = 'left'; c.fillText(lv.label, lx + fs * 0.7, y - fs * 0.15)
  }
  // 왼쪽: 층 높이 치수 (아래→위로 읽기)
  const dx = L - fs * 1.6
  line(dx, px(cx, levels[0].h, cz).y + fs * 0.4, dx, px(cx, levels[levels.length - 1].h, cz).y - fs * 0.4)
  for (let i = 0; i < levels.length; i++) {
    const y = px(cx, levels[i].h, cz).y
    tick(dx, y); line(dx - fs * 0.4, y, L - fs * 0.3, y)
    if (i + 1 < levels.length) {
      const y2 = px(cx, levels[i + 1].h, cz).y
      c.save(); c.translate(dx - fs * 0.35, (y + y2) / 2); c.rotate(-Math.PI / 2); c.textAlign = 'center'; c.textBaseline = 'bottom'; c.fillText(mmText(levels[i + 1].h - levels[i].h), 0, 0); c.restore()
    }
  }
  // 아래: 전체 폭 치수
  const dy = Y0 + fs * 1.8
  line(L - fs * 0.4, dy, R + fs * 0.4, dy); tick(L, dy); tick(R, dy)
  line(L, Y0 + fs * 0.4, L, dy + fs * 0.5); line(R, Y0 + fs * 0.4, R, dy + fs * 0.5)
  const width = side === 'front' || side === 'back' ? wb.x1 - wb.x0 : wb.y1 - wb.y0
  c.textAlign = 'center'; c.textBaseline = 'bottom'; c.fillText(mmText(width), (L + R) / 2, dy - fs * 0.2)
  return cv
}
// CAD 평면도 한 장: SVG 글자와 같은 그림의 PNG
export async function renderPlanCad(plan: P.Plan, title: string, theme: CadTheme, long: number) {
  const probe = cadDocument(plan, { theme, title }, 1)
  const scale = long / Math.max(probe.width, probe.height)
  const doc = cadDocument(plan, { theme, title }, scale)
  const url = URL.createObjectURL(new Blob([doc.svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('평면도 그림을 만들지 못했어요.')); img.src = url })
    const cv = document.createElement('canvas'); cv.width = doc.width; cv.height = doc.height
    ;(cv.getContext('2d') as CanvasRenderingContext2D).drawImage(img, 0, 0, doc.width, doc.height)
    return { canvas: cv, svg: doc.svg }
  } finally { URL.revokeObjectURL(url) }
}

// 어느 버튼으로 열었는지: 평면도 내보내기 → 평면도만, 그 밖 → 입면도·조감도
let focus: 'plan' | 'elev' = 'elev'
export function setDrawingFocus(f: 'plan' | 'elev') { focus = f }
export function renderDrawingTab({ body, out, run, setProg }: TabCtx) {
  const planFirst = focus === 'plan'
  focus = 'elev'
  const cutOn = S.section.mode !== 'off'
  const shots: Shot[] = [...SIDES, 'aerial']
  body.innerHTML = `<div class="rs-fields">
    <div class="rs-field wide"><label>그릴 것</label><div class="rs-row rs-dshots">${check('d-plan', `평면도 (층마다 ${S.project.floors.length}장)`, planFirst)}${shots.map((s) => check(`d-${s}`, SHOT_LABEL[s], !planFirst)).join('')}</div></div>
    <div class="rs-field"><label for="d-pstyle">평면도 모양</label><select id="d-pstyle">${opt('dark', 'CAD (어두운 바탕)', S.cad ? 'dark' : 'print')}${opt('print', '인쇄용 (흰 바탕)', S.cad ? 'dark' : 'print')}</select></div>
    <div class="rs-field"><label for="d-fmt">입면도 모양</label><select id="d-fmt">${opt('cad', 'CAD (어두운 바탕 + 높이 치수)', S.cad ? 'cad' : 'line')}${opt('line', '선화 (도면처럼)', S.cad ? 'cad' : 'line')}${opt('colorline', '컬러 + 선화', '')}${opt('png', '컬러', '')}</select></div>
    <div class="rs-field"><label for="d-size">긴 변</label><select id="d-size">${opt('1920', '1920px', '1920')}${opt('2560', '2560px', '')}${opt('3840', '3840px', '')}</select></div>
    <div class="rs-field">${check('d-label', '그림에 이름 넣기 (정면도 등)', true)}</div>
    <div class="rs-field">${check('d-trans', '투명 배경 (입면도)', false)}</div>
    <div class="rs-field wide">${check('d-cut', cutOn ? `지금 단면 자르기 적용 (${SECTION_LABEL[S.section.mode as 'h']}) → 단면도` : '단면 자르기가 꺼져 있어요 (왼쪽 도면 칸에서 켜요)', cutOn, !cutOn)}</div>
  </div>
  <p class="rs-note">평면도는 층마다 CAD 도면(치수·축선·방 이름·그린 표시)을 PNG와 SVG로 만들어요. 입면도는 건물 전체(모든 층과 지붕)를 앞·뒤·옆에서 똑바로 본 그림이에요. 평면도의 아래쪽이 정면이에요. 조감도는 앞 왼쪽 위에서 내려다본 컬러 그림이에요.</p>
  <div class="rs-row"><button class="rs-btn primary" id="d-go">도면 만들기</button></div>`
  body.querySelector('#d-go')?.addEventListener('click', () => run(async () => {
    const pick = shots.filter((s) => (body.querySelector(`#d-${s}`) as HTMLInputElement).checked)
    const withPlan = (body.querySelector('#d-plan') as HTMLInputElement).checked
    if (!pick.length && !withPlan) throw new Error('그릴 것을 하나 이상 골라주세요.')
    const fmtRaw = (body.querySelector('#d-fmt') as HTMLSelectElement).value
    const cadFmt = fmtRaw === 'cad'
    const format = (cadFmt ? 'line' : fmtRaw) as OutFormat
    const pstyle = (body.querySelector('#d-pstyle') as HTMLSelectElement).value as CadTheme
    const long = Number((body.querySelector('#d-size') as HTMLSelectElement).value)
    const label = (body.querySelector('#d-label') as HTMLInputElement).checked
    const transparent = (body.querySelector('#d-trans') as HTMLInputElement).checked
    const cut = (body.querySelector('#d-cut') as HTMLInputElement).checked ? exportSectionPlane() : null
    const gal = document.createElement('div'); gal.className = 'rs-gallery rs-dgallery'
    out.replaceChildren(gal)
    const made: { name: string; blob: Blob }[] = []
    const total = pick.length + (withPlan ? S.project.floors.length : 0)
    const show = (blob: Blob, name: string, cap: string, extra?: HTMLElement) => {
      const fig = document.createElement('figure')
      const img = document.createElement('img'); img.src = URL.createObjectURL(blob); img.dataset.blob = '1'; img.alt = name
      const fc = document.createElement('figcaption'); fc.textContent = cap
      fig.append(img, fc, dlLink(blob, name, '저장'))
      if (extra) fig.append(extra)
      gal.append(fig)
    }
    if (withPlan) {
      for (let i = 0; i < S.project.floors.length; i++) {
        const f = S.project.floors[i]
        const title = `${f.name} 평면도`
        const r = await renderPlanCad(f.plan, title, pstyle, long)
        setProg((i + 1) / total)
        const blob = await toBlob(r.canvas, 'image/png'), svg = new Blob([r.svg], { type: 'image/svg+xml' })
        const name = fileName([S.project.name, title, `${r.canvas.width}x${r.canvas.height}`], 'png'), sname = fileName([S.project.name, title], 'svg')
        made.push({ name, blob }, { name: sname, blob: svg })
        show(blob, name, `${title} · ${r.canvas.width}×${r.canvas.height} · SVG 같이`, dlLink(svg, sname, 'SVG 저장'))
      }
    }
    const done = total - pick.length
    for (let i = 0; i < pick.length; i++) {
      const s = pick[i]
      const asCad = cadFmt && s !== 'aerial'
      let cv = await renderShot(S.project, s, format, asCad ? false : transparent, long, cut, (r) => setProg((done + i + r) / total), asCad ? CAD_MARGIN : 0.06)
      if (asCad) cv = cadElevation(cv, S.project, s as Side)
      const title = `${SHOT_LABEL[s]}${cut && s !== 'aerial' ? ' (단면)' : ''}`
      if (label) drawLabel(cv, title, asCad)
      const blob = await toBlob(cv, 'image/png')
      const name = fileName([S.project.name, title, `${cv.width}x${cv.height}`], 'png')
      made.push({ name, blob })
      show(blob, name, `${title} · ${cv.width}×${cv.height}`)
    }
    if (made.length > 1) {
      const z = await zipBlob(made)
      const row = document.createElement('div'); row.className = 'rs-dl'
      row.append(dlLink(z, fileName([S.project.name, '도면'], 'zip'), `도면 ${made.length}장 ZIP으로 저장 (${kb(z.size)})`))
      out.prepend(row)
    }
  }))
}
