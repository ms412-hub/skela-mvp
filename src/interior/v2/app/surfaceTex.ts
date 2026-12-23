// 벽·바닥 재질 그림: 512px 그림판에 코드로 무늬를 그린다 (밝은 회색 → 고른 색을 곱해 칠함).
// 무늬는 이음매 없이 반복되게 그리고, 상자 면에는 실제 cm 크기에 맞춰 붙인다(setSurfaceUV).
// 같은 재질 그림은 한 번만 만들어 모든 벽·바닥이 같이 쓴다.
import * as THREE from 'three'
import { TEX_INFO, type SurfaceTex } from '../surfaces.ts'

const S = 512
// 늘 같은 무늬가 나오게 정해진 씨앗으로 섞는 수
function rng(seed: number) {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
const gray = (v: number, a = 1) => { const c = Math.round(Math.max(0, Math.min(1, v)) * 255); return `rgba(${c},${c},${c},${a})` }

// 가장자리를 넘는 모양은 반대쪽에도 그려서 이음매가 안 보이게
function wrap(draw: (dx: number, dy: number) => void) { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) draw(dx, dy) }

// 점마다 작은 얼룩 (amp: 세기)
function speckle(ctx: CanvasRenderingContext2D, r: () => number, amp: number) {
  const img = ctx.getImageData(0, 0, S, S), d = img.data
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 2 * amp * 255; for (let k = 0; k < 3; k++) d[i + k] = Math.max(0, Math.min(255, d[i + k] + n)) }
  ctx.putImageData(img, 0, 0)
}
// 큰 얼룩 (콘크리트·대리석 바탕)
function blotches(ctx: CanvasRenderingContext2D, r: () => number, n: number, lo: number, hi: number, alpha: number) {
  for (let i = 0; i < n; i++) {
    const x = r() * S, y = r() * S, rad = 30 + r() * 120, v = lo + r() * (hi - lo)
    wrap((dx, dy) => {
      const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad)
      g.addColorStop(0, gray(v, alpha)); g.addColorStop(1, gray(v, 0))
      ctx.fillStyle = g; ctx.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2)
    })
  }
}

// 나무 판: 가로 줄마다 길이가 다른 판자, 판자마다 밝기와 나뭇결
function planks(ctx: CanvasRenderingContext2D, r: () => number, rows: number) {
  const h = S / rows
  for (let row = 0; row < rows; row++) {
    const y = row * h
    let x = -r() * S
    while (x < S) {
      const len = S * (0.45 + r() * 0.45), v = 0.8 + r() * 0.16
      for (const dx of [0, S, -S]) {
        if (x + dx > S || x + dx + len < 0) continue
        ctx.fillStyle = gray(v); ctx.fillRect(x + dx, y, len, h)
        // 나뭇결: 판자 안의 가는 물결선
        ctx.save(); ctx.beginPath(); ctx.rect(x + dx, y, len, h); ctx.clip()
        const seed = r()
        for (let k = 0; k < 7; k++) {
          ctx.strokeStyle = gray(v - 0.12 - r() * 0.08, 0.35); ctx.lineWidth = 0.6 + r() * 1.2
          ctx.beginPath()
          const gy = y + (k + 0.5) * (h / 7) + (r() - 0.5) * 3
          for (let s = 0; s <= len; s += 16) ctx.lineTo(x + dx + s, gy + Math.sin((s / len) * Math.PI * (2 + seed * 3) + k) * 2.2)
          ctx.stroke()
        }
        ctx.restore()
        ctx.fillStyle = gray(0.5); ctx.fillRect(x + dx, y, 1.5, h) // 판자 끝 틈
      }
      x += len
    }
    ctx.fillStyle = gray(0.5); ctx.fillRect(0, y, S, 2) // 줄 사이 틈
  }
}

// 줄눈이 있는 벽돌·돌: rows 줄, 줄마다 칸 widths(합이 S)
function masonry(ctx: CanvasRenderingContext2D, r: () => number, rowsH: number[], cellsOf: (row: number) => number[], offsetOf: (row: number) => number, mortar: number, lo: number, hi: number) {
  ctx.fillStyle = gray(0.62); ctx.fillRect(0, 0, S, S)
  let y = 0
  rowsH.forEach((h, row) => {
    let x = offsetOf(row)
    for (const w of cellsOf(row)) {
      const v = lo + r() * (hi - lo)
      for (const dx of [0, -S, S]) {
        ctx.fillStyle = gray(v); ctx.fillRect(x + dx + mortar / 2, y + mortar / 2, w - mortar, h - mortar)
        ctx.fillStyle = gray(v + 0.05, 0.5); ctx.fillRect(x + dx + mortar / 2, y + mortar / 2, w - mortar, 2) // 윗 모서리 빛
      }
      x += w
    }
    y += h
  })
}
// 합이 S가 되게 나누기
function split(r: () => number, n: number, jitter: number) {
  const raw = Array.from({ length: n }, () => 1 + (r() - 0.5) * jitter), sum = raw.reduce((a, b) => a + b, 0)
  const out = raw.map((v) => Math.round((v / sum) * S))
  out[n - 1] += S - out.reduce((a, b) => a + b, 0)
  return out
}

function paint(kind: SurfaceTex, ctx: CanvasRenderingContext2D) {
  const r = rng(kind.length * 7919 + kind.charCodeAt(0))
  ctx.fillStyle = gray(0.92); ctx.fillRect(0, 0, S, S)
  switch (kind) {
    case 'wood': planks(ctx, r, 8); speckle(ctx, r, 0.03); break
    case 'tile': {
      const n = 2, t = S / n
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { ctx.fillStyle = gray(0.9 + r() * 0.06); ctx.fillRect(i * t, j * t, t, t) }
      speckle(ctx, r, 0.02)
      ctx.fillStyle = gray(0.62)
      for (let i = 0; i <= n; i++) { ctx.fillRect(i * t - 2, 0, 4, S); ctx.fillRect(0, i * t - 2, S, 4) }
      break
    }
    case 'marble': {
      blotches(ctx, r, 18, 0.86, 0.98, 0.5)
      for (let k = 0; k < 9; k++) {
        let x = r() * S, y = r() * S, a = r() * Math.PI * 2
        const pts: [number, number][] = []
        for (let s = 0; s < 70; s++) { a += (r() - 0.5) * 0.5; x += Math.cos(a) * 9; y += Math.sin(a) * 9; pts.push([x, y]) }
        const w = 0.6 + r() * 2.2, v = 0.55 + r() * 0.2
        wrap((dx, dy) => {
          for (const [lw, al] of [[w * 4, 0.06], [w, 0.4]] as const) {
            ctx.strokeStyle = gray(v, al); ctx.lineWidth = lw; ctx.beginPath()
            pts.forEach(([px, py], i) => (i ? ctx.lineTo(px + dx, py + dy) : ctx.moveTo(px + dx, py + dy))); ctx.stroke()
          }
        })
      }
      break
    }
    case 'carpet': ctx.fillStyle = gray(0.88); ctx.fillRect(0, 0, S, S); blotches(ctx, r, 30, 0.8, 0.95, 0.25); speckle(ctx, r, 0.09); break
    case 'concrete': {
      ctx.fillStyle = gray(0.86); ctx.fillRect(0, 0, S, S)
      blotches(ctx, r, 40, 0.72, 0.97, 0.35); speckle(ctx, r, 0.05)
      for (let k = 0; k < 120; k++) { ctx.fillStyle = gray(0.55, 0.5); ctx.beginPath(); ctx.arc(r() * S, r() * S, 0.6 + r() * 1.6, 0, Math.PI * 2); ctx.fill() } // 작은 기공
      break
    }
    case 'wallpaper': {
      ctx.fillStyle = gray(0.95); ctx.fillRect(0, 0, S, S)
      for (let i = 0; i < 8; i++) { ctx.fillStyle = gray(0.9, 0.6); ctx.fillRect(i * 64, 0, 22, S) } // 은은한 세로 줄무늬
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { // 작은 마름모 점
        const cx = i * 64 + 43, cy = j * 64 + (i % 2 ? 32 : 0)
        wrap((dx, dy) => { ctx.fillStyle = gray(0.86, 0.7); ctx.beginPath(); ctx.moveTo(cx + dx, cy + dy - 5); ctx.lineTo(cx + dx + 4, cy + dy); ctx.lineTo(cx + dx, cy + dy + 5); ctx.lineTo(cx + dx - 4, cy + dy); ctx.fill() })
      }
      speckle(ctx, r, 0.015)
      break
    }
    case 'brick': {
      const rows = 14, h = S / rows
      masonry(ctx, r, Array(rows).fill(h), () => Array(5).fill(S / 5), (row) => (row % 2 ? -S / 10 : 0), 5, 0.74, 0.95)
      speckle(ctx, r, 0.05)
      break
    }
    case 'stone': {
      const rowsH = split(r, 6, 0.7)
      masonry(ctx, r, rowsH, () => split(r, 3 + Math.floor(r() * 2), 0.8), () => -r() * 60, 7, 0.68, 0.95)
      speckle(ctx, r, 0.06)
      break
    }
    case 'plain': break
  }
}

// 나무 판넬 벽은 판자가 세로로 서게 돌린다
function canvasFor(kind: SurfaceTex, vertical: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = S
  const ctx = c.getContext('2d')!
  paint(kind, ctx)
  if (!vertical) return c
  const v = document.createElement('canvas'); v.width = v.height = S
  const vc = v.getContext('2d')!
  vc.translate(S / 2, S / 2); vc.rotate(Math.PI / 2); vc.drawImage(c, -S / 2, -S / 2)
  return v
}

type Pair = { map: THREE.Texture; bump: THREE.Texture }
const cache = new Map<string, Pair | null>()
function textures(kind: SurfaceTex, wall: boolean): Pair | null {
  if (kind === 'plain') return null
  const key = `${kind}:${wall && kind === 'wood' ? 'v' : 'h'}`
  if (cache.has(key)) return cache.get(key)!
  let pair: Pair | null = null
  try {
    const c = canvasFor(kind, wall && kind === 'wood')
    const make = (srgb: boolean) => {
      const t = new THREE.CanvasTexture(c)
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.anisotropy = 4
      if (srgb) t.colorSpace = THREE.SRGBColorSpace
      return t
    }
    pair = { map: make(true), bump: make(false) }
  } catch { pair = null } // 그림판을 못 쓰면(시험 환경 등) 색만
  cache.set(key, pair)
  return pair
}

// 재질 + 색으로 재질 만들기. plain이거나 그림을 못 만들면 색만 칠한 재질
export function surfaceMaterial(kind: SurfaceTex, wall: boolean, color: string, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const info = TEX_INFO[kind], tx = textures(kind, wall)
  return new THREE.MeshStandardMaterial({ color, roughness: info.rough, metalness: 0, ...(tx ? { map: tx.map, bumpMap: tx.bump, bumpScale: info.bump } : {}), ...extra })
}

// 상자·판 면에 실제 cm 크기대로 무늬 좌표 붙이기. 점 위치(cm) + 덧셈값(ox, oy, oz)을 무늬 한 장 크기(size)로 나눈다.
//  - 위·아래 면: (x, z) · 앞·뒤 면: (x, y) · 옆면: (z, y)
//  - ox에 벽을 따라 잰 자리를 넣으면, 문·창문으로 나뉜 벽 조각끼리 무늬가 이어진다. flipX: 뒤로 돌린 판(바깥벽 겉면)
export function setSurfaceUV(geo: THREE.BufferGeometry, size: number, ox = 0, oy = 0, oz = 0, flipX = false) {
  const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal')
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    const x = (flipX ? -pos.getX(i) : pos.getX(i)) + ox, y = pos.getY(i) + oy, z = pos.getZ(i) + oz
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i))
    const [u, v] = ay > 0.5 ? [x, -z] : ax > 0.5 ? [z, y] : [x, y]
    uv[i * 2] = u / size; uv[i * 2 + 1] = v / size
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

// 재질 고르기 버튼에 넣을 작은 그림 (data URL). 무늬를 실제 크기 비율로 잘라 고른 색을 곱한다. 못 만들면 '' (색 네모만)
const swCache = new Map<string, string>()
export function swatchUrl(kind: SurfaceTex, wall: boolean, color: string): string {
  const key = `${kind}:${wall ? 1 : 0}:${color}`
  const hit = swCache.get(key)
  if (hit !== undefined) return hit
  let url = ''
  try {
    const N = 96
    const c = document.createElement('canvas'); c.width = c.height = N
    const ctx = c.getContext('2d')!
    // 그림 한 칸 = 약 120cm 넓이로 보이게: 무늬 한 장(size cm)이 차지할 몫만큼 잘라 그린다
    const src = kind === 'plain' ? null : canvasFor(kind, wall && kind === 'wood')
    if (src) {
      const part = Math.min(1, 120 / TEX_INFO[kind].size)
      if (part >= 1) { const n = Math.ceil(1 / part); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) ctx.drawImage(src, (i * N) / n, (j * N) / n, N / n, N / n) }
      else ctx.drawImage(src, 0, 0, S * part, S * part, 0, 0, N, N)
      // 작은 그림에서는 줄눈·결이 흐려 보여서, 무늬를 한 번 더 곱해 진하게 한다
      ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(c, 0, 0)
      // 타일 줄눈은 작게 줄이면 사라지므로 이 크기에 맞게 다시 긋는다 (타일 2×2장)
      if (kind === 'tile') { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(120,120,120,0.9)'; for (const v of [0, N / 2 - 1, N - 2]) { ctx.fillRect(v, 0, 2, N); ctx.fillRect(0, v, N, 2) } }
    } else { ctx.fillStyle = '#ebebeb'; ctx.fillRect(0, 0, N, N) }
    ctx.globalCompositeOperation = 'multiply'
    ctx.fillStyle = color; ctx.fillRect(0, 0, N, N)
    url = c.toDataURL('image/png')
  } catch { url = '' }
  swCache.set(key, url)
  return url
}
