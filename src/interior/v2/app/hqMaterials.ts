// 고급 가구 재질: 재질 종류(나무·천·도자기·금속…)마다 거칠기·반짝임을 다르게 주고, 나무결·천 짜임·돌 알갱이 무늬를 직접 그려 붙인다.
// 받은 그림 파일 없이 화면에서 그린다 (무료, 저작권 걱정 없음). 반짝이는 재질이 비출 "주변 방 그림"도 직접 그린다.
// 화면이 없는 곳(테스트)에서는 무늬 없이 색만 쓴다.
import * as THREE from 'three'
import { HQ_TEX_SIZE, type MatKey, type MatKind } from '../hq/kit.ts'

// rough: 거칠기(작을수록 반짝), metal: 금속 느낌, env: 주변이 비치는 세기, bump: 무늬의 오돌토돌함
const SPEC: Record<MatKind, { rough: number; metal: number; env: number; bump?: number }> = {
  wood: { rough: 0.5, metal: 0, env: 0.35, bump: 0.5 },
  fabric: { rough: 0.97, metal: 0, env: 0.06, bump: 1.1 },
  paint: { rough: 0.48, metal: 0, env: 0.45 },
  metal: { rough: 0.28, metal: 0.9, env: 1 },
  ceramic: { rough: 0.1, metal: 0, env: 0.75 },
  glass: { rough: 0.05, metal: 0.35, env: 0.9 },
  mirror: { rough: 0.02, metal: 1, env: 1.1 },
  leaf: { rough: 0.62, metal: 0, env: 0.18 },
  stone: { rough: 0.25, metal: 0, env: 0.5, bump: 0.15 },
  glow: { rough: 0.35, metal: 0, env: 0.2 },
  paper: { rough: 0.85, metal: 0, env: 0.05 },
}

const N = 512
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
// 무늬는 밝은 회색으로 그린다 → 가구 색과 곱해져서 색은 그대로, 결만 얹힌다
function paintTex(kind: MatKind, c: CanvasRenderingContext2D) {
  const r = rng(kind.length * 977 + 13)
  c.fillStyle = '#f4f4f4'; c.fillRect(0, 0, N, N)
  if (kind === 'wood') {
    // 굵은 띠(나이테 색 차이) + 가는 결. 결은 가로(u)로 흐르고, 물결은 한 장 안에서 딱 한 바퀴 돌아 이어 붙여도 티가 안 난다
    for (let i = 0; i < 9; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '120,90,60' : '255,255,255'},${0.05 + r() * 0.07})`; const y = r() * N, h = 20 + r() * 70; c.fillRect(0, y, N, h); c.fillRect(0, y - N, N, h) }
    for (let i = 0; i < 150; i++) {
      const y0 = r() * N, amp = 1.5 + r() * 5, ph = r() * 6.283, k = 1 + Math.floor(r() * 2)
      c.strokeStyle = `rgba(70,45,25,${0.05 + r() * 0.16})`; c.lineWidth = 0.5 + r() * 1.3
      c.beginPath()
      for (let x = 0; x <= N; x += 8) { const y = y0 + Math.sin((x / N) * 6.283 * k + ph) * amp; if (x === 0) c.moveTo(x, y); else c.lineTo(x, y) }
      c.stroke()
    }
  } else if (kind === 'fabric') {
    // 씨실·날실: 4픽셀마다 번갈아 어둡고 밝게 + 잔 보풀
    for (let y = 0; y < N; y += 4) for (let x = 0; x < N; x += 4) {
      const up = ((x >> 2) + (y >> 2)) % 2 === 0, v = Math.min(255, (up ? 250 : 234) + (r() - 0.5) * 12)
      c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(x, y, 4, 4)
      c.fillStyle = 'rgba(0,0,0,0.07)'; if (up) c.fillRect(x, y + 3, 4, 1); else c.fillRect(x + 3, y, 1, 4)
    }
  } else if (kind === 'stone') {
    for (let i = 0; i < 2600; i++) { const v = r() < 0.5 ? 255 : 90; c.fillStyle = `rgba(${v},${v},${v},${0.05 + r() * 0.16})`; const s = 0.6 + r() * 2.2; c.fillRect(r() * N, r() * N, s, s) }
  }
}
// 반짝이는 재질에 비칠 방 그림 (가로로 한 바퀴): 밝은 천장, 벽, 어두운 바닥, 그리고 환한 창 두 개
function paintEnv(c: CanvasRenderingContext2D, w: number, h: number) {
  const g = c.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.3, '#ebe7df'); g.addColorStop(0.52, '#cfc9be'); g.addColorStop(0.6, '#8f8577'); g.addColorStop(1, '#5d564c')
  c.fillStyle = g; c.fillRect(0, 0, w, h)
  for (const [x, ww] of [[0.12, 0.13], [0.62, 0.2]] as const) {
    const wg = c.createRadialGradient(x * w + (ww * w) / 2, h * 0.36, 2, x * w + (ww * w) / 2, h * 0.36, ww * w)
    wg.addColorStop(0, 'rgba(255,255,255,1)'); wg.addColorStop(0.45, 'rgba(255,255,255,0.9)'); wg.addColorStop(1, 'rgba(255,255,255,0)')
    c.fillStyle = wg; c.fillRect(x * w - ww * w, h * 0.1, ww * w * 3, h * 0.5)
  }
  // 방 안 물건들의 어렴풋한 그림자 (거울·유리에 뭔가 비치는 느낌이 나게)
  for (const [x, ww, y0, hh, al] of [[0.33, 0.07, 0.3, 0.3, 0.2], [0.44, 0.1, 0.42, 0.18, 0.16], [0.86, 0.06, 0.26, 0.34, 0.18], [0.93, 0.05, 0.4, 0.2, 0.14]] as const) {
    c.fillStyle = `rgba(70,62,52,${al})`; c.fillRect(x * w, y0 * h, ww * w, hh * h)
  }
}

type Pair = { map: THREE.Texture; bump: THREE.Texture }
const texCache = new Map<MatKind, Pair | null>()
function textures(kind: MatKind): Pair | null {
  if (!HQ_TEX_SIZE[kind]) return null
  if (texCache.has(kind)) return texCache.get(kind)!
  let pair: Pair | null = null
  try {
    const cv = document.createElement('canvas'); cv.width = cv.height = N
    paintTex(kind, cv.getContext('2d')!)
    const mk = (srgb: boolean) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t }
    pair = { map: mk(true), bump: mk(false) }
  } catch { pair = null }
  texCache.set(kind, pair)
  return pair
}
let env: THREE.Texture | null | undefined
function envMap(): THREE.Texture | null {
  if (env !== undefined) return env
  try {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256
    paintEnv(cv.getContext('2d')!, 512, 256)
    env = new THREE.CanvasTexture(cv)
    env.mapping = THREE.EquirectangularReflectionMapping
    env.colorSpace = THREE.SRGBColorSpace
  } catch { env = null }
  return env
}

// 밤에는 비치는 빛도 어둡게: 시간대가 바뀌면 화면 쪽에서 이 값을 바꾸고 재질들을 다시 맞춘다
let envLevel = 1
export const hqEnvLevel = () => envLevel
export function setHqEnvLevel(v: number, root?: THREE.Object3D) {
  envLevel = v
  root?.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
    if (m && typeof m.userData?.hqEnv === 'number') m.envMapIntensity = m.userData.hqEnv * v
  })
}

// 재질 하나 만들기. 가구마다 따로 만든다 (선택 강조·조명 켜기가 가구마다 따로 돼야 한다). 무늬 그림은 같이 쓴다
export function hqMaterial(key: MatKey): THREE.MeshStandardMaterial {
  const i = key.indexOf('|'), kind = key.slice(0, i) as MatKind, color = key.slice(i + 1)
  const sp = SPEC[kind] ?? SPEC.paint, tx = textures(kind), e = envMap()
  const m = new THREE.MeshStandardMaterial({
    color, roughness: sp.rough, metalness: sp.metal,
    ...(tx ? { map: tx.map, bumpMap: tx.bump, bumpScale: sp.bump ?? 0.3 } : {}),
    ...(e ? { envMap: e, envMapIntensity: sp.env * envLevel } : {}),
  })
  m.userData.hqEnv = sp.env
  m.userData.hqKind = kind
  return m
}
export const hqKindOf = (key: MatKey) => key.slice(0, key.indexOf('|')) as MatKind

// 가구 밑의 부드러운 그늘: 바닥에 닿은 자리가 살짝 어두워야 가구가 떠 보이지 않는다.
// 가운데는 어둡고 가장자리로 갈수록 사라지는 그림 한 장을 가구 크기에 맞춰 바닥에 깐다 (모든 가구가 같은 그림을 같이 쓴다)
let shadowTex: THREE.Texture | null | undefined
const shadowGeo = new THREE.PlaneGeometry(1, 1)
shadowGeo.rotateX(-Math.PI / 2)
shadowGeo.userData.shared = true
export function contactShadow(w: number, d: number): THREE.Mesh | null {
  if (shadowTex === undefined) {
    try {
      const n = 128, cv = document.createElement('canvas'); cv.width = cv.height = n
      const ctx = cv.getContext('2d')!, img = ctx.createImageData(n, n)
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const u = Math.abs((x + 0.5) / n * 2 - 1), v = Math.abs((y + 0.5) / n * 2 - 1)
        const dist = (u ** 4 + v ** 4) ** 0.25, t = Math.min(1, Math.max(0, (1 - dist) / 0.42)) // 둥근 네모 모양으로 옅어진다
        img.data[(y * n + x) * 4 + 3] = Math.round(255 * 0.5 * t * t * (3 - 2 * t))
      }
      ctx.putImageData(img, 0, 0)
      shadowTex = new THREE.CanvasTexture(cv)
    } catch { shadowTex = null }
  }
  if (!shadowTex) return null
  const m = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, toneMapped: false }))
  m.scale.set(w + 22, 1, d + 22)
  m.position.y = 0.7
  m.renderOrder = 1
  m.raycast = () => {} // 눌러도 잡히지 않게 (바닥·가구를 그대로 누를 수 있다)
  m.userData.contactShadow = true
  return m
}
