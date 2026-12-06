// 전개도: 방 하나의 네 벽을 방 안에서 똑바로 찍고, 바닥 가장자리를 축으로 상자를 펴듯 눕혀 보여 준다.
// 펼친 그림(십자 모양)은 PNG로 저장한다. 벽 이름은 시계 방향 A(위쪽) B(오른쪽) C(아래쪽) D(왼쪽)
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { buildBoxesV2 } from '../scene2.ts'
import * as PR from '../project.ts'
import { WALL_LETTER, WALL_NAME, WALL_SIDES, foldAngle, roomFloorView, unfoldLayout, wallElevationView, type RoomRect, type WallSide } from '../drawings.ts'
import { fileName } from '../exportJob.ts'
import type { OutFormat } from '../camera.ts'
import { S } from './state.ts'
import { addBoxes } from './sceneBoxes.ts'
import { disposeGroup } from './threeUtil.ts'
import { modal, opt } from './dom.ts'
import { dlLink, toBlob } from './files.ts'
import { drawScene, makeExportScene, orthoCam } from './exporter.ts'
import { floorName } from './store.ts'

const PX_PER_CM = 3, MAX_PX = 2048
type Shots = { floor: HTMLCanvasElement } & Record<WallSide, HTMLCanvasElement>

// 방 안 네 벽과 바닥을 찍는다 (지금 층, 내보내기 제외 가구는 뺀다)
export async function shootRoom(room: RoomRect, format: OutFormat, onProgress?: (r: number) => void): Promise<Shots> {
  const plan = S.plan
  const boxes = buildBoxesV2(plan, { forExport: true })
  const made = makeExportScene({ format, transparent: false, flat: true }, room, 0, (g, matFor) => addBoxes(g, plan, boxes, 0, false, matFor, { color: PR.exteriorColor(S.project) }, S.models).meshes)
  const views = [['floor', roomFloorView(room)] as const, ...WALL_SIDES.map((s) => [s, wallElevationView(room, s)] as const)]
  const out = {} as Shots
  try {
    for (let i = 0; i < views.length; i++) {
      const [key, v] = views[i]
      const k = Math.min(PX_PER_CM, MAX_PX / Math.max(v.width, v.height))
      out[key] = await drawScene(made.scene, made.lineMats, orthoCam(v), Math.max(8, Math.round(v.width * k)), Math.max(8, Math.round(v.height * k)))
      onProgress?.((i + 1) / views.length)
    }
  } finally { disposeGroup(made.scene) }
  return out
}

// 펼친 전개도 한 장: 바닥 가운데, 네 벽을 바깥으로 눕혀 붙이고 이름·치수를 적는다
export function composeUnfold(room: RoomRect, shots: Shots, title: string): HTMLCanvasElement {
  const w = room.x1 - room.x0, d = room.y1 - room.y0, H = room.height
  const L = unfoldLayout(w, d, H)
  const k = Math.min(PX_PER_CM, 4096 / Math.max(L.width, L.height))
  const cv = document.createElement('canvas')
  cv.width = Math.round(L.width * k); cv.height = Math.round(L.height * k)
  const c = cv.getContext('2d') as CanvasRenderingContext2D
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, cv.width, cv.height)
  const put = (img: HTMLCanvasElement, p: { x: number; y: number; w: number; h: number; rot: number }) => {
    const side = p.rot % 180 !== 0
    const dw = (side ? p.h : p.w) * k, dh = (side ? p.w : p.h) * k
    c.save()
    c.translate((p.x + p.w / 2) * k, (p.y + p.h / 2) * k)
    c.rotate((p.rot * Math.PI) / 180)
    c.drawImage(img, -dw / 2, -dh / 2, dw, dh)
    c.restore()
    c.strokeStyle = '#1d2120'; c.lineWidth = Math.max(1, k * 0.6)
    c.strokeRect(p.x * k, p.y * k, p.w * k, p.h * k)
  }
  put(shots.floor, L.floor)
  for (const s of WALL_SIDES) put(shots[s], L[s])
  // 벽 이름: 벽 그림 바깥쪽 가장자리 가운데
  const fs = Math.max(13, Math.round(Math.min(cv.width, cv.height) * 0.022))
  c.font = `700 ${fs}px "Pretendard", "Noto Sans KR", system-ui, sans-serif`
  c.textAlign = 'center'; c.textBaseline = 'middle'
  const tag = (text: string, x: number, y: number) => {
    const tw = c.measureText(text).width + fs
    c.fillStyle = 'rgba(255,255,255,0.9)'; c.fillRect(x - tw / 2, y - fs * 0.8, tw, fs * 1.6)
    c.fillStyle = '#1d2120'; c.fillText(text, x, y)
  }
  const mid = (p: { x: number; y: number; w: number; h: number }) => ({ x: (p.x + p.w / 2) * k, y: (p.y + p.h / 2) * k })
  tag(`${WALL_LETTER.top} ${WALL_NAME.top}`, mid(L.top).x, fs * 1.2)
  tag(`${WALL_LETTER.bottom} ${WALL_NAME.bottom}`, mid(L.bottom).x, cv.height - fs * 1.2)
  tag(`${WALL_LETTER.left} ${WALL_NAME.left}`, L.left.w * k / 2, L.left.y * k + fs * 1.2)
  tag(`${WALL_LETTER.right} ${WALL_NAME.right}`, (L.right.x + L.right.w / 2) * k, L.right.y * k + fs * 1.2)
  // 왼쪽 위 빈 칸: 제목과 치수
  c.textAlign = 'left'; c.fillStyle = '#1d2120'
  c.fillText(`전개도 · ${title}`, fs, fs * 1.4)
  c.font = `400 ${Math.round(fs * 0.85)}px "Pretendard", "Noto Sans KR", system-ui, sans-serif`
  c.fillText(`가로 ${Math.round(w)} × 세로 ${Math.round(d)} × 높이 ${Math.round(H)} cm`, fs, fs * 3)
  return cv
}

/* ───── 펼쳐 보는 창 ───── */
// 바닥을 가운데 두고, 각 벽은 바닥 가장자리 축에 매단다. 축을 돌리면 벽이 섰다(0) 눕는다(1)
function buildFoldModel(room: RoomRect, shots: Shots) {
  const w = room.x1 - room.x0, d = room.y1 - room.y0, H = room.height
  const root = new THREE.Group()
  const tex = (cv: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t }
  const back = new THREE.MeshBasicMaterial({ color: 0xd9ddd8, side: THREE.BackSide })
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: tex(shots.floor) }))
  floor.rotation.x = -Math.PI / 2
  root.add(floor)
  const hinges: THREE.Group[] = []
  // 바깥 방향(-z가 바깥이 되도록 돌림)과 축 자리, 벽 길이
  const spec: Record<WallSide, { at: [number, number]; yaw: number; len: number }> = {
    top: { at: [0, -d / 2], yaw: 0, len: w },
    bottom: { at: [0, d / 2], yaw: Math.PI, len: w },
    right: { at: [w / 2, 0], yaw: -Math.PI / 2, len: d },
    left: { at: [-w / 2, 0], yaw: Math.PI / 2, len: d },
  }
  for (const s of WALL_SIDES) {
    const sp = spec[s]
    const base = new THREE.Group()
    base.position.set(sp.at[0], 0.5, sp.at[1])
    base.rotation.y = sp.yaw
    const hinge = new THREE.Group()
    base.add(hinge)
    const geo = new THREE.PlaneGeometry(sp.len, H)
    geo.rotateX(-Math.PI / 2) // 눕힌 상태: 그림 위쪽이 바깥(-z), 아래쪽(바닥 선)이 축
    geo.translate(0, 0, -H / 2)
    hinge.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex(shots[s]) })), new THREE.Mesh(geo, back))
    root.add(base)
    hinges.push(hinge)
  }
  return { root, setOpen: (open: number) => { for (const h of hinges) h.rotation.x = foldAngle(open) }, size: Math.max(w, d) + 2 * H }
}

export function openUnfold(room: RoomRect) {
  const title = `${S.project.name} ${floorName(S.project.currentFloorId)}`
  const { el, close } = modal(`<h3>전개도 · 방 펼쳐 보기</h3>
    <p class="rs-note">방 안에서 네 벽을 똑바로 본 그림을 바닥 둘레에 펼쳤어요. 끌어서 돌려 보고, 아래 막대로 접었다 펼쳐요.</p>
    <div class="rs-unfold" id="u-view"><div class="rs-unfold-wait" id="u-wait">벽 찍는 중…</div></div>
    <div class="rs-row rs-unfold-ctl">
      <button class="rs-btn" id="u-fold">접기</button>
      <input type="range" id="u-open" min="0" max="100" value="0" aria-label="접기 ↔ 펼치기" />
      <button class="rs-btn" id="u-unfold">펼치기</button>
      <select id="u-fmt" aria-label="그림 모양">${opt('colorline', '컬러 + 선화', 'colorline')}${opt('png', '컬러', '')}${opt('line', '선화', '')}</select>
    </div>
    <div class="rs-result" id="u-out"></div>
    <div class="rs-row"><button class="rs-btn primary" id="u-png">펼친 전개도 PNG 만들기</button><span class="rs-spacer"></span><button class="rs-btn" id="u-close">닫기</button></div>`)
  el.querySelector('.rs-dialog')?.classList.add('wide')
  const host = el.querySelector('#u-view') as HTMLElement
  const wait = el.querySelector('#u-wait') as HTMLElement
  const slider = el.querySelector('#u-open') as HTMLInputElement
  const outEl = el.querySelector('#u-out') as HTMLElement
  const r = new THREE.WebGLRenderer({ antialias: true })
  r.setPixelRatio(Math.min(devicePixelRatio, 2))
  host.prepend(r.domElement)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xf3f4f1)
  const cam = new THREE.PerspectiveCamera(40, 1, 10, 50000)
  const ctl = new OrbitControls(cam, r.domElement)
  ctl.enableDamping = true
  ctl.maxPolarAngle = Math.PI * 0.49
  let model: ReturnType<typeof buildFoldModel> | null = null
  let shots: Shots | null = null
  let open = 0, goal = 0, raf = 0, alive = true
  const setOpen = (v: number) => { open = v; model?.setOpen(v); slider.value = String(Math.round(v * 100)) }
  const resize = () => { const w = host.clientWidth || 600, h = host.clientHeight || 400; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix() }
  const loop = () => {
    if (!alive) return
    if (Math.abs(goal - open) > 0.001) setOpen(open + Math.sign(goal - open) * Math.min(Math.abs(goal - open), 0.02))
    ctl.update()
    r.render(scene, cam)
    raf = requestAnimationFrame(loop)
  }
  const load = async (format: OutFormat) => {
    wait.hidden = false
    shots = await shootRoom(room, format)
    if (!alive) return
    if (model) { scene.remove(model.root); disposeGroup(model.root) }
    model = buildFoldModel(room, shots)
    scene.add(model.root)
    model.setOpen(open)
    wait.hidden = true
  }
  ;(async () => {
    await load('colorline')
    const m = model as ReturnType<typeof buildFoldModel> | null // load 안에서 채운다
    if (!m) return
    resize()
    const sz = m.size
    cam.position.set(sz * 0.35, sz * 0.95, sz * 0.75)
    ctl.target.set(0, 0, 0)
    ctl.update()
    loop()
    window.setTimeout(() => { goal = 1 }, 500) // 상자 모양으로 보여 주고 펼친다
  })()
  new ResizeObserver(resize).observe(host)
  slider.addEventListener('input', () => { goal = Number(slider.value) / 100; setOpen(goal) })
  el.querySelector('#u-fold')?.addEventListener('click', () => { goal = 0 })
  el.querySelector('#u-unfold')?.addEventListener('click', () => { goal = 1 })
  el.querySelector('#u-fmt')?.addEventListener('change', (e) => { void load((e.target as HTMLSelectElement).value as OutFormat) })
  el.querySelector('#u-png')?.addEventListener('click', async () => {
    if (!shots) return
    const cv = composeUnfold(room, shots, title)
    const blob = await toBlob(cv, 'image/png')
    const name = fileName([S.project.name, floorName(S.project.currentFloorId), '전개도', `${cv.width}x${cv.height}`], 'png')
    const img = document.createElement('img'); img.src = URL.createObjectURL(blob); img.dataset.blob = '1'; img.alt = name; img.className = 'rs-unfold-img'
    const dl = document.createElement('div'); dl.className = 'rs-dl'; dl.append(dlLink(blob, name))
    outEl.replaceChildren(img, dl)
  })
  const done = () => { alive = false; cancelAnimationFrame(raf); if (model) disposeGroup(model.root); ctl.dispose(); r.dispose(); r.forceContextLoss() }
  el.querySelector('#u-close')?.addEventListener('click', () => { done(); close() })
  el.addEventListener('click', (e) => { if (e.target === el) done() })
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') done() })
  ;(window as unknown as { __unfold?: unknown }).__unfold = { get open() { return open }, get ready() { return !!model }, room, setOpen: (v: number) => { goal = v; setOpen(v) }, compose: () => shots && composeUnfold(room, shots, title) }
}
