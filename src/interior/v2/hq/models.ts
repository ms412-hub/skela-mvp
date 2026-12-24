// 고급 가구 모양 28가지: 우리가 직접 코드로 만든다 (받은 파일 없음). 화면 API 없이 도형만 계산한다.
// 가구의 실제 크기(w 폭, d 깊이, h 높이, cm)에 맞춰 그때그때 만든다 → 크기를 바꿔도 다리·손잡이가 늘어나지 않고, 길어지면 문짝·쿠션 수가 늘어난다.
// 좌표: 가구 바닥 가운데가 원점, 뒤가 -z, 앞이 +z. c: 가구 대표 색.
import type * as THREE from 'three'
import { Kit, darken, lighten, mk, seeded, type MatKey } from './kit.ts'

type Build = (k: Kit, w: number, d: number, h: number, c: string) => void
const STEEL = mk('metal', '#b9bec3'), DARK_METAL = mk('metal', '#2e3236'), WALNUT = mk('wood', '#5a4232')

// 네 귀퉁이 다리 (끝이 가는 원기둥). inset: 가장자리에서 안으로 들어온 거리
function legs(k: Kit, mat: MatKey, w: number, d: number, y: number, h: number, inset: number, rTop: number, rBot: number) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(mat, sx * (w / 2 - inset), y, sz * (d / 2 - inset), rTop, rBot, h)
}
// 문짝·서랍 앞판을 가로 cols, 세로 rows로 나눠 붙이고 손잡이를 단다. z: 붙일 면, dir: 그 면이 보는 쪽(+1 앞, -1 뒤)
function fronts(k: Kit, o: { mat: MatKey; hmat?: MatKey; x0: number; x1: number; y0: number; y1: number; z: number; cols: number; rows: number; kind: 'door' | 'drawer'; dir?: 1 | -1; handleAt?: 'mid' | 'low' | 'high'; frame?: number; panel?: MatKey }) {
  const dir = o.dir ?? 1, t = 1.8, gap = 0.5, cw = (o.x1 - o.x0) / o.cols, rh = (o.y1 - o.y0) / o.rows
  for (let i = 0; i < o.cols; i++) for (let j = 0; j < o.rows; j++) {
    const cx = o.x0 + (i + 0.5) * cw, y = o.y0 + j * rh + gap / 2
    k.box(o.frame && o.panel ? o.panel : o.mat, cx, y, o.z + (dir * t) / 2, cw - gap, rh - gap, t, { r: 0.5, grain: o.kind === 'door' ? 'y' : 'x' })
    if (o.frame) { // 문짝 테두리 틀: 가장자리 네 변을 살짝 도드라지게 (가운데가 들어가 보인다)
      const fw = o.frame, fd = 1, fz = o.z + dir * (t + fd / 2 - 0.1), W = cw - gap, H = rh - gap
      for (const sx of [-1, 1]) k.box(o.mat, cx + sx * (W / 2 - fw / 2), y, fz, fw, H, fd, { r: 0.35, grain: 'y' })
      for (const sy of [0, 1]) k.box(o.mat, cx, y + sy * (H - fw), fz, W - fw * 2, fw, fd, { r: 0.35, grain: 'x' })
    }
    if (!o.hmat) continue
    const hz = o.z + dir * (t + 0.9)
    if (o.kind === 'drawer') k.box(o.hmat, cx, y + (rh - gap) * 0.62, hz, Math.min(16, cw * 0.32), 1.1, 1.2, { r: 0.5 })
    else {
      // 문 손잡이: 두 짝이 만나는 쪽(가운데)에 세로 막대
      const side = o.cols === 1 ? 1 : i % 2 === 0 ? 1 : -1, len = Math.min(14, rh * 0.3)
      const hy = o.handleAt === 'low' ? y + 3 : o.handleAt === 'high' ? y + rh - gap - 3 - len : y + (rh - gap - len) / 2
      k.box(o.hmat, cx + side * (cw / 2 - 3.2), hy, hz, 1.1, len, 1.2, { r: 0.5 })
    }
  }
}
// 앞판 두께 + 손잡이가 나온 만큼: 몸통을 이만큼 뒤로 물려야 손잡이가 가구 크기 밖으로 안 나간다
const FD = 3.4
// 물꼭지: 세운 대 + 앞으로 뻗은 주둥이
function faucet(k: Kit, x: number, y: number, z: number, hgt = 14, reach = 11, dir: 'x' | 'z' = 'z') {
  k.cyl(STEEL, x, y, z, 1.6, 2, 1.2).cyl(STEEL, x, y + 1.2, z, 1.1, 1.1, hgt)
  if (dir === 'z') k.box(STEEL, x, y + hgt, z + reach / 2 - 1, 2, 2, reach, { r: 0.9 })
  else k.box(STEEL, x + reach / 2 - 1, y + hgt, z, reach, 2, 2, { r: 0.9 })
}

const bed: Build = (k, w, d, h, c) => {
  const wood = mk('wood', c), legH = h * 0.17, frameH = h * 0.25, matY = legH + frameH, matH = h * 0.27, top = matY + matH
  legs(k, wood, w, d, 0, legH, 5, 3, 2.4)
  k.box(wood, 0, legH, 3, w, frameH, d - 6, { r: 1.5, grain: 'z' })
  k.box(wood, 0, 0, -d / 2 + 3, w, h, 6, { r: 2, grain: 'x' }) // 머리판
  const np = w >= 120 ? 2 : 1, hw = (w - 10) / np // 머리판에 댄 푹신한 판
  for (let i = 0; i < np; i++) k.box(mk('fabric', '#b9ae9f'), -w / 2 + 5 + (i + 0.5) * hw, matY + 2, -d / 2 + 7.2, hw - 1.2, h - matY - 5, 3.6, { r: 1.7 })
  k.box(mk('fabric', '#f3f0ea'), 0, matY, 3, w - 8, matH, d - 14, { r: 5 }) // 매트리스
  const duvet = mk('fabric', '#efe9df'), dl = d * 0.6
  k.box(duvet, 0, top - 3.5, d / 2 - dl / 2 - 2, w - 3, 8, dl, { r: 3.6 }) // 이불
  k.box(mk('fabric', '#fbfaf7'), 0, top - 2.5, d / 2 - dl - 2 + 8, w - 2.5, 8, 16, { r: 3.8 }) // 접은 이불 깃
  k.box(mk('fabric', '#7f93a6'), 0, top - 3, d / 2 - 2 - d * 0.2, w - 1.5, 8.4, d * 0.17, { r: 3.8 }) // 발치에 걸친 담요
  const n = w >= 120 ? 2 : 1, pw = (w - 12) / n
  for (let i = 0; i < n; i++) k.box(mk('fabric', '#ffffff'), -w / 2 + 6 + (i + 0.5) * pw, top - 1, -d / 2 + 8 + 20, pw - 7, 9.5, 36, { r: 4.6, rx: -0.12 })
}
const sofa: Build = (k, w, d, h, c) => {
  const fab = mk('fabric', c), soft = mk('fabric', lighten(c, 0.1)), legH = h * 0.1, aw = Math.min(22, w * 0.09 + 4), bt = d * 0.24, inner = w - aw * 2
  legs(k, WALNUT, w, d, 0, legH, 7, 2.6, 1.8)
  for (const s of [-1, 1]) k.box(fab, s * (w / 2 - aw / 2), legH, 0, aw, h * 0.56, d, { r: 6 }) // 팔걸이
  k.box(fab, 0, legH, 0, inner + 2, h * 0.26, d - 2, { r: 3 })
  k.box(fab, 0, legH, -d / 2 + bt / 2, inner + 2, h - legH, bt, { r: 6 }) // 등판
  const n = Math.max(1, Math.round(inner / 72)), cw = inner / n, seatY = legH + h * 0.26, sd = d - bt
  for (let i = 0; i < n; i++) {
    const x = -inner / 2 + (i + 0.5) * cw
    k.box(soft, x, seatY, -d / 2 + bt + sd / 2, cw - 1, h * 0.15, sd - 1, { r: 4.5 }) // 방석
    k.box(soft, x, seatY + h * 0.13, -d / 2 + bt + d * 0.07, cw - 3, h * 0.38, d * 0.17, { r: 5.5, rx: -0.14 }) // 등쿠션
  }
  if (inner >= 120) { // 양 끝에 기대 놓은 작은 쿠션
    const ps = Math.min(40, h * 0.42), accent = mk('fabric', lighten(c, 0.62))
    for (const sgn of [-1, 1]) k.box(accent, sgn * (inner / 2 - ps * 0.42), seatY + h * 0.14, -d / 2 + bt + d * 0.24, ps, ps, 11, { r: 5.2, rx: -0.3, rz: sgn * 0.16 })
  }
}
const dining: Build = (k, w, d, h, c) => {
  const wood = mk('wood', c), top = 4.5
  k.box(wood, 0, h - top, 0, w, top, d, { r: 1.2, grain: 'x' })
  legs(k, wood, w, d, 0, h - top, 6.5, 3.2, 2.2)
  for (const s of [-1, 1]) { k.box(wood, 0, h - top - 7, s * (d / 2 - 7), w - 16, 7, 2.2, { r: 0.6 }); k.box(wood, s * (w / 2 - 7), h - top - 7, 0, 2.2, 7, d - 16, { r: 0.6 }) }
}
const chair: Build = (k, w, d, h, c) => {
  const wood = mk('wood', c), sy = h * 0.5, bx = w / 2 - 3.5, bz = -d / 2 + 3
  for (const s of [-1, 1]) {
    k.cyl(wood, s * bx, 0, d / 2 - 3.5, 2, 1.5, sy) // 앞다리
    k.cyl(wood, s * bx, 0, bz, 1.9, 1.5, h - 1) // 뒷다리가 등받이 기둥으로 올라간다
    k.box(wood, s * bx, sy * 0.42, 0, 1.8, 2.4, d - 9, { r: 0.7, grain: 'z' }) // 옆 가로대
  }
  k.box(wood, 0, sy * 0.3, d / 2 - 3.5, w - 9, 2.2, 1.8, { r: 0.7, grain: 'x' })
  k.box(wood, 0, sy - 6, 0, w - 4, 4.5, d - 5, { r: 1 }) // 앉는 판 밑 틀
  k.box(wood, 0, sy - 2, 0, w, 3.4, d, { r: 1.5 })
  k.box(mk('fabric', lighten(c, 0.55)), 0, sy + 1, 1, w - 5, 3.6, d - 7, { r: 1.7 })
  k.box(wood, 0, h - 9, bz, w - 3, 9, 2.8, { r: 1.3, grain: 'x' }) // 등받이 위 가로대
  k.box(wood, 0, sy + (h - sy) * 0.22, bz, w - 7, 3.2, 2, { r: 0.9, grain: 'x' })
  const n = Math.max(2, Math.round((w - 12) / 8)), y0 = sy + (h - sy) * 0.22 + 2.6, y1 = h - 8 // 세로 살
  for (let i = 0; i < n; i++) k.box(wood, -w / 2 + 7 + ((w - 14) * (i + 0.5)) / n, y0, bz, 2.6, y1 - y0, 1.5, { r: 0.6, grain: 'y' })
}
const desk: Build = (k, w, d, h, c) => {
  const wood = mk('wood', c), top = 3.5
  k.box(wood, 0, h - top, 0, w, top, d, { r: 1, grain: 'x' })
  if (w < 90) { legs(k, DARK_METAL, w, d, 0, h - top, 4, 1.7, 1.7); return }
  const dw = Math.min(42, w * 0.36), px = w / 2 - dw / 2 - 2
  k.box(wood, px, 2, -1, dw, h - top - 2, d - 6, { r: 0.8, grain: 'y' }) // 서랍 통
  fronts(k, { mat: mk('wood', lighten(c, 0.07)), hmat: DARK_METAL, x0: px - dw / 2 + 0.6, x1: px + dw / 2 - 0.6, y0: 3, y1: h - top - 0.6, z: d / 2 - 4, cols: 1, rows: 3, kind: 'drawer' })
  for (const sz of [-1, 1]) k.box(DARK_METAL, -w / 2 + 5, 0, sz * (d / 2 - 5), 3.4, h - top, 3.4, { r: 0.6 })
  k.box(DARK_METAL, -w / 2 + 5, 8, 0, 2.4, 2.4, d - 10, { r: 0.5 })
}
const table: Build = (k, w, d, h, c) => {
  const wood = mk('wood', c)
  k.box(wood, 0, h - 4, 0, w, 4, d, { r: 1.8, grain: 'x' })
  legs(k, wood, w, d, 0, h - 4, 5, 2.4, 1.8)
  k.box(wood, 0, h * 0.28, 0, w - 16, 2.4, d - 14, { r: 0.8, grain: 'x' })
}
const wardrobe: Build = (k, w, d, h, c) => {
  const body = mk('paint', c), n = Math.max(1, Math.round(w / 55))
  k.box(mk('paint', darken(c, 0.45)), 0, 0, -3, w - 4, 6, d - 8, { r: 0.4 })
  k.box(body, 0, 6, -FD / 2, w, h - 6, d - FD, { r: 1 })
  fronts(k, { mat: mk('paint', lighten(c, 0.05)), hmat: DARK_METAL, x0: -w / 2 + 0.6, x1: w / 2 - 0.6, y0: 6.6, y1: h - 3.6, z: d / 2 - FD, cols: n, rows: 1, kind: 'door', frame: 7, panel: mk('paint', darken(c, 0.045)) })
  k.box(mk('paint', lighten(c, 0.05)), 0, h - 3, -FD / 2 + 0.9, w, 3, d - FD + 1.8, { r: 0.7 }) // 위 몰딩
}
const BOOKS = ['#a8473d', '#d9b45a', '#3f6a8a', '#5d7d58', '#e6dfd0', '#7a4f6d', '#c9793f', '#2f3d4c', '#b9c4c9', '#8a5a3c']
const bookshelf: Build = (k, w, d, h, c) => {
  const wood = mk('wood', c), t = 2.4, n = Math.max(2, Math.round(h / 36)), gap = (h - 4 - t) / n
  for (const s of [-1, 1]) k.box(wood, s * (w / 2 - t / 2), 0, 0, t, h, d, { r: 0.6, grain: 'y' })
  k.box(mk('wood', darken(c, 0.14)), 0, 4, -d / 2 + 0.6, w - t * 2, h - 4, 1, { r: 0.2, grain: 'y' })
  k.box(wood, 0, h - t, 0, w - t * 2 + 0.4, t, d, { r: 0.6, grain: 'x' })
  const rnd = seeded(Math.round(w * 7 + h * 13 + d))
  for (let j = 0; j < n; j++) {
    const y = 4 + j * gap
    k.box(wood, 0, y, 0.4, w - t * 2 + 0.4, t, d - 0.8, { r: 0.5, grain: 'x' })
    // 책: 왼쪽부터 채우다가 중간에 멈춘다 (칸마다 다르게)
    let x = -w / 2 + t + 1.2
    const stop = -w / 2 + t + (w - t * 2) * (0.55 + rnd() * 0.42)
    while (x < stop) {
      const bw = 2.4 + rnd() * 3.2, bh = (gap - t) * (0.62 + rnd() * 0.3), bd = d * (0.62 + rnd() * 0.22)
      if (x + bw > w / 2 - t - 1) break
      k.box(mk('paper', BOOKS[Math.floor(rnd() * BOOKS.length)]), x + bw / 2, y + t, -d / 2 + 1.4 + bd / 2, bw - 0.25, bh, bd, { r: 0.3 })
      x += bw
    }
  }
}
const tv: Build = (k, w, d, h, c) => {
  const wood = mk('wood', c), sh = Math.min(50, h * 0.36), n = Math.max(2, Math.round(w / 60))
  legs(k, DARK_METAL, w, d, 0, 6, 6, 1.4, 1.1)
  k.box(wood, 0, 6, -0.8, w, sh - 6, d - 1.6, { r: 1.4, grain: 'x' })
  fronts(k, { mat: mk('wood', lighten(c, 0.06)), x0: -w / 2 + 1.6, x1: w / 2 - 1.6, y0: 7.4, y1: sh - 1.6, z: d / 2 - 1.8, cols: n, rows: 1, kind: 'drawer' })
  const sw = Math.min(w * 0.8, (h - sh - 9) * 1.72), scr = sw / 1.78, z = -d * 0.12
  k.box(DARK_METAL, 0, sh, z, 36, 1.2, 18, { r: 0.5 }).box(DARK_METAL, 0, sh + 1, z - 1, 8, 6, 3, { r: 0.6 })
  k.box(mk('paint', '#101113'), 0, sh + 6, z - 1.2, sw + 1.4, scr + 1.4, 2.6, { r: 0.8 })
  k.box(mk('glass', '#1d1f22'), 0, sh + 6.7, z + 0.5, sw, scr, 1, { r: 0.4 }) // 화면 (TV 켜기는 이 색으로 찾는다)
}
const rug: Build = (k, w, d, h, c) => {
  // 긴 쪽의 양 끝에 술을 단다 (그만큼 몸통은 줄인다)
  const fr = 3.2, alongX = w >= d, bw = alongX ? w - fr * 2 : w, bd = alongX ? d : d - fr * 2
  k.box(mk('fabric', darken(c, 0.2)), 0, 0, 0, bw, h * 0.55, bd, { r: 0.3 })
  k.box(mk('fabric', lighten(c, 0.3)), 0, 0, 0, bw - 12, h * 0.7, bd - 12, { r: 0.3 })
  k.box(mk('fabric', c), 0, 0, 0, bw - 20, h * 0.86, bd - 20, { r: 0.3 })
  k.box(mk('fabric', lighten(c, 0.3)), 0, 0, 0, Math.max(4, bw - 44), h, Math.max(4, bd - 44), { r: 0.3 }) // 안쪽 무늬: 밝은 띠
  if (bw > 60 && bd > 60) k.box(mk('fabric', darken(c, 0.08)), 0, 0, 0, bw - 50, h * 0.93, bd - 50, { r: 0.3 })
  const side = alongX ? d : w, n = Math.max(6, Math.round(side / 4.5)), tas = mk('fabric', '#efe6d4')
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const t = -side / 2 + 1.5 + ((side - 3) * (i + 0.5)) / n
    if (alongX) k.box(tas, s * (w / 2 - fr / 2), 0, t, fr, h * 0.3, 1.5, { r: 0.2 })
    else k.box(tas, t, 0, s * (d / 2 - fr / 2), 1.5, h * 0.3, fr, { r: 0.2 })
  }
}
const plant: Build = (k, w, d, h, c) => {
  const s = Math.min(w, d), ph = h * 0.28, rt = s * 0.36, rb = s * 0.25, sx = w / s, sz = d / s // 네모가 아니면 타원으로
  k.lathe(mk('ceramic', '#e7e1d6'), 0, 0, 0, [[0, 0], [rb, 0], [rb + 0.6, 0.8], [rt, ph - 2.2], [rt + 1.2, ph - 1.4], [rt + 1.2, ph], [rt - 1.2, ph], [rt - 1.8, ph - 2.6], [0, ph - 2.6]], { sx, sz })
  k.lathe(mk('paint', '#3a2a1f'), 0, ph - 3.4, 0, [[0, 0], [rt - 1.9, 0], [rt - 1.9, 1], [0, 1]], { sx, sz }) // 흙
  const bark = mk('wood', '#6b5038'), rnd = seeded(Math.round(s * 31 + h)), cy = h * 0.66, ry = (h - ph) * 0.42
  k.cyl(bark, 0, ph - 3, 0, 0.9, 1.6, h * 0.5)
  // 얇고 길쭉한 잎: 줄기 둘레로 돌아가며 위로 갈수록 작게, 바깥쪽 아래로 살짝 처지게
  const N = 30, leaf = [lighten(c, 0.14), c, darken(c, 0.16)]
  for (let i = 0; i < N; i++) {
    const a = i * 2.39996, t = (i + 0.5) / N, rad = 0.35 + 0.65 * Math.sqrt(1 - (2 * t - 1) ** 2), br = s * (0.2 - 0.06 * t + rnd() * 0.04)
    const px = Math.cos(a) * rad * (w / 2 - br), pz = Math.sin(a) * rad * (d / 2 - br), py = Math.min(h - br, cy + (2 * t - 1) * (ry - br * 0.6))
    k.blob(mk('leaf', leaf[i % 3]), px, py, pz, br, br * 0.14, br * 0.62, { ry: -a, rz: -0.25 - rnd() * 0.5, rx: (rnd() - 0.5) * 0.5 })
    if (i % 5 === 0) k.cyl(bark, px * 0.5, py - 1, pz * 0.5, 0.45, 0.45, Math.hypot(px, pz) * 0.9 + 2, { rz: Math.PI / 2 - 0.35, ry: -a }) // 잔가지
  }
  // 옆으로 가장 멀리 뻗은 잎 네 장 (가구 크기 끝까지 닿게)
  const eb = s * 0.2
  for (const [ex, ez] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) k.blob(mk('leaf', ex ? c : lighten(c, 0.1)), ex * (w / 2 - eb), cy + ez * 4 - ex * 3, ez * (d / 2 - eb), eb, eb * 0.14, eb * 0.62, { ry: ez ? Math.PI / 2 : 0, rz: ex * -0.35, rx: ez * 0.35 })
}
const pendant: Build = (k, w, d, h, c) => {
  const s = Math.min(w, d), r = s / 2, sb = h * 0.632, sh = Math.max(10, s * 0.62), paint = mk('paint', c), sx = w / s, sz = d / s
  k.cyl(DARK_METAL, 0, h - 2, 0, 5, 5, 2).cyl(mk('paint', '#2b2b2b'), 0, sb + sh, 0, 0.4, 0.4, h - 2 - sb - sh, { seg: 8 })
  // 등갓: 바깥을 둥글게 올라갔다가 안쪽을 내려오는 얇은 종 모양 (옆선을 잘게 나눠 매끈하게)
  const N = 12, dome = (R: number, H: number, t: number): [number, number] => [1.2 + (R - 1.2) * Math.cos((t * Math.PI) / 2) ** 0.7, H * Math.sin((t * Math.PI) / 2)]
  const prof: [number, number][] = []
  for (let i = 0; i <= N; i++) prof.push(dome(r, sh, i / N))
  for (let i = N; i >= 0; i--) prof.push(dome(r - 0.9, sh - 0.9, i / N))
  prof.push([r, 0])
  k.lathe(paint, 0, sb, 0, prof, { sx, sz, seg: 40 })
  k.blob(mk('glow', '#fff4d6'), 0, sb + sh * 0.3, 0, r * 0.3, r * 0.3, r * 0.3)
}
const stool: Build = (k, w, d, h, c) => {
  const wood = mk('wood', c), r = Math.min(w, d) / 2, a = r * 0.62, ex = w / 2 / r, ez = d / 2 / r
  k.lathe(wood, 0, h - 4.6, 0, [[0, 0], [r - 1.6, 0], [r, 1.4], [r, 3.4], [r - 1.2, 4.6], [0, 4.6]], { sx: ex, sz: ez })
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(wood, sx * a * ex, 0, sz * a * ez, 1.7, 1.3, h - 4.4)
  k.ring(DARK_METAL, 0, h * 0.3, 0, a * 1.414, 0.75, { sx: ex, sz: ez })
}
const ottoman: Build = (k, w, d, h, c) => {
  legs(k, mk('wood', '#8a6a4a'), w, d, 0, h * 0.24, 5.5, 2.1, 1.5)
  k.box(mk('fabric', c), 0, h * 0.22, 0, w, h * 0.78, d, { r: Math.min(7, h * 0.2) })
}
const dresser: Build = (k, w, d, h, c) => {
  const body = mk('paint', c), n = Math.max(1, Math.round(w / 60)), face = mk('paint', lighten(c, 0.05))
  k.box(mk('paint', darken(c, 0.4)), 0, 0, 0, w - 6, 5, d - 6, { r: 0.4 })
  k.box(body, 0, 5, 0, w - 1.2, h - 9, d - FD * 2, { r: 0.8 })
  k.box(mk('wood', '#8a6a4a'), 0, h - 4, 0, w, 4, d, { r: 1, grain: 'x' })
  for (const dir of [1, -1] as const) fronts(k, { mat: face, hmat: STEEL, x0: -w / 2 + 1.2, x1: w / 2 - 1.2, y0: 5.6, y1: h - 4.6, z: dir * (d / 2 - FD), cols: n, rows: 3, kind: 'drawer', dir })
}
const vanity: Build = (k, w, d, h, c) => {
  const body = mk('paint', c), th = h * 0.5
  k.box(body, 0, th - 3.5, 0, w, 3.5, d, { r: 1 })
  k.box(body, 0, th - 15.5, -1, w - 8, 12, d - 6, { r: 0.8 })
  fronts(k, { mat: mk('paint', lighten(c, 0.04)), hmat: STEEL, x0: -w / 2 + 4.6, x1: w / 2 - 4.6, y0: th - 15, y1: th - 4, z: d / 2 - 4, cols: 2, rows: 1, kind: 'drawer' })
  legs(k, body, w, d, 0, th - 15.5, 5.5, 2.1, 1.5)
  const mw = w * 0.7, mh = h - th - 2
  k.box(mk('wood', '#c8a46e'), 0, th, -d / 2 + 3, mw, mh, 3, { r: 1.8, grain: 'y' })
  k.box(mk('mirror', '#dfe9ee'), 0, th + 3.5, -d / 2 + 4.7, mw - 7, mh - 7, 0.6, { r: 0.25 })
}
const mirror: Build = (k, w, d, h, c) => {
  k.box(mk('wood', c), 0, 0, -d * 0.12, w, h, d * 0.55, { r: 1.6, grain: 'y' })
  k.box(mk('mirror', '#dfe9ee'), 0, 6, d * 0.17, w - 8, h - 12, 0.6, { r: 0.25 })
}
const TOP_DARK = mk('stone', '#42464a'), TOP_LIGHT = mk('stone', '#ece8e1')
const counter: Build = (k, w, d, h, c) => {
  const n = Math.max(1, Math.round(w / 60)), mw = w / n, body = mk('paint', c), sink = n >= 2
  const sx = -w / 2 + mw / 2, sw = Math.min(46, mw - 12), sd = Math.min(38, d - 22), szc = 2, deep = 17 // 개수대 자리·크기·깊이
  k.box(mk('paint', '#34383b'), 0, 0, -3, w - 1, 9, d - 9, { r: 0.3 })
  if (!sink) k.box(body, 0, 9, -FD / 2, w - 0.6, h - 13, d - FD, { r: 0.8 })
  else {
    // 개수대 칸은 몸통을 낮추고(그 위로 통이 들어간다) 옆판·뒤판으로 막는다
    k.box(body, mw / 2, 9, -FD / 2, w - mw - 0.6, h - 13, d - FD, { r: 0.8 })
    k.box(body, sx, 9, -FD / 2, mw - 0.6, h - 13 - deep - 2, d - FD, { r: 0.8 })
    k.box(body, -w / 2 + 1.2, 9, -FD / 2, 1.8, h - 13, d - FD, { r: 0.4 })
    k.box(body, sx, 9, -d / 2 + 1.2, mw - 0.6, h - 13, 1.8, { r: 0.4 })
  }
  fronts(k, { mat: mk('paint', lighten(c, 0.05)), hmat: STEEL, x0: -w / 2 + 0.6, x1: w / 2 - 0.6, y0: 9.6, y1: h - 4.6, z: d / 2 - FD, cols: n, rows: 1, kind: 'door', handleAt: 'high' })
  if (!sink) k.box(TOP_DARK, 0, h - 4, 0, w, 4, d, { r: 0.8 })
  else {
    // 상판: 개수대 구멍을 비우고 네 조각으로
    const x0 = sx - sw / 2, x1 = sx + sw / 2, z0 = szc - sd / 2, z1 = szc + sd / 2
    k.box(TOP_DARK, (-w / 2 + x0) / 2, h - 4, 0, x0 + w / 2, 4, d, { r: 0.6 })
    k.box(TOP_DARK, (x1 + w / 2) / 2, h - 4, 0, w / 2 - x1, 4, d, { r: 0.6 })
    k.box(TOP_DARK, sx, h - 4, (-d / 2 + z0) / 2, sw + 0.4, 4, z0 + d / 2, { r: 0.6 })
    k.box(TOP_DARK, sx, h - 4, (z1 + d / 2) / 2, sw + 0.4, 4, d / 2 - z1, { r: 0.6 })
    k.tub(STEEL, sx, h - deep, szc, sw + 2.4, sd + 2.4, deep - 0.2, 1.3, 5) // 통
    k.box(STEEL, sx, h - deep - 0.6, szc, sw + 1, 0.9, sd + 1, { r: 0.3 }) // 바닥
    k.cyl(mk('metal', '#4a4f54'), sx, h - deep + 0.3, szc, 2.4, 2.4, 0.3) // 배수구
    faucet(k, sx, h, -d / 2 + (z0 + d / 2) / 2, 18, (z0 + d / 2) / 2 + sd * 0.42)
  }
  if (n >= 3) { // 인덕션
    const x = w / 2 - mw / 2
    k.box(mk('glass', '#15171a'), x, h, 1, Math.min(54, mw - 5), 0.7, Math.min(46, d - 12), { r: 0.3 })
    for (const ix of [-1, 1]) for (const iz of [-1, 1]) k.ring(mk('metal', '#6a7075'), x + ix * 12, h + 0.75, 1 + iz * 10.5, ix * iz > 0 ? 7.5 : 5.6, 0.35)
  }
}
const upper: Build = (k, w, d, h, c) => {
  const y = h * 0.682, n = Math.max(1, Math.round(w / 60))
  k.box(mk('paint', c), 0, y, -FD / 2, w, h - y, d - FD, { r: 0.8 })
  fronts(k, { mat: mk('paint', lighten(c, 0.05)), hmat: STEEL, x0: -w / 2 + 0.6, x1: w / 2 - 0.6, y0: y + 0.6, y1: h - 0.6, z: d / 2 - FD, cols: n, rows: 1, kind: 'door', handleAt: 'low' })
}
const island: Build = (k, w, d, h, c) => {
  const n = Math.max(1, Math.round(w / 60)), bd = d - 25
  k.box(mk('paint', '#2c3033'), 0, 0, 8, w - 6, 8, bd - 6, { r: 0.3 })
  k.box(mk('paint', c), 0, 8, 9, w - 3, h - 12, bd, { r: 0.8 })
  fronts(k, { mat: mk('paint', lighten(c, 0.07)), hmat: STEEL, x0: -w / 2 + 2, x1: w / 2 - 2, y0: 8.6, y1: h - 4.6, z: 9 + bd / 2, cols: n, rows: 1, kind: 'door', handleAt: 'high' })
  k.box(TOP_LIGHT, 0, h - 4, 0, w, 4, d, { r: 1 })
}
const fridge: Build = (k, w, d, h, c) => {
  const body = mk('metal', c), face = mk('metal', lighten(c, 0.08)), split = h * 0.37, cols = w >= 75 ? 2 : 1
  legs(k, DARK_METAL, w, d, 0, 3, 5, 1.6, 1.6)
  k.box(body, 0, 3, -2, w, h - 3, d - 4, { r: 2 })
  fronts(k, { mat: face, x0: -w / 2 + 0.5, x1: w / 2 - 0.5, y0: split + 0.3, y1: h - 0.5, z: d / 2 - 4, cols, rows: 1, kind: 'door' })
  fronts(k, { mat: face, x0: -w / 2 + 0.5, x1: w / 2 - 0.5, y0: 3.5, y1: split - 0.3, z: d / 2 - 4, cols: 1, rows: 1, kind: 'drawer' })
  const hz = d / 2 - 0.9, len = (h - split) * 0.42, hy = split + (h - split) * 0.12
  if (cols === 2) for (const s of [-1, 1]) k.box(STEEL, s * 3.6, hy, hz, 1.5, len, 1.8, { r: 0.7 })
  else k.box(STEEL, w / 2 - 6, hy, hz, 1.5, len, 1.8, { r: 0.7 })
  k.box(STEEL, 0, split - 8, hz, w * 0.5, 1.5, 1.8, { r: 0.7 })
}
const toilet: Build = (k, w, d, h, c) => {
  const cer = mk('ceramic', c), bh = h * 0.5, sx = w * 0.47, sz = d * 0.37, bz = d / 2 - sz * 1.05
  k.box(cer, 0, h * 0.43, -d / 2 + d * 0.145, w * 0.94, h * 0.5, d * 0.25, { r: 3.2 }) // 물탱크
  k.box(cer, 0, h * 0.93, -d / 2 + d * 0.145, w, h * 0.05, d * 0.29, { r: 1.2 })
  k.cyl(STEEL, 0, h * 0.98, -d / 2 + d * 0.145, 2.2, 2.2, Math.min(0.8, h * 0.02))
  k.box(cer, 0, 0, -d * 0.255, w * 0.56, bh * 0.78, d * 0.17, { r: 4 }) // 탱크와 변기를 잇는 몸통 (변기 안쪽으로 튀어나오지 않게 뒤에만)
  k.lathe(cer, 0, 0, bz, [[0, 0], [0.6, 0], [0.64, 0.05 * bh], [0.66, 0.4 * bh], [0.8, 0.72 * bh], [0.95, 0.9 * bh], [1, 0.96 * bh], [1, bh], [0.8, bh], [0.74, 0.82 * bh], [0.5, 0.64 * bh], [0.25, 0.57 * bh], [0, 0.56 * bh]], { sx, sz })
  k.lathe(cer, 0, bh, bz, [[0.74, 0], [1.03, 0], [1.04, 1], [1, 2], [0.76, 2], [0.74, 1], [0.74, 0]], { sx, sz }) // 앉는 자리
  k.lathe(mk('glass', '#9fc3cf'), 0, 0.57 * bh, bz, [[0, 0], [0.4, 0], [0.4, 0.07 * bh], [0, 0.07 * bh]], { sx, sz }) // 고인 물
}
const basin: Build = (k, w, d, h, c) => {
  const cer = mk('ceramic', c), sh = h * 0.594
  k.box(mk('wood', '#b08b63'), 0, sh * 0.3, -1.5, w - 4, sh * 0.7 - 9, d - 5, { r: 1, grain: 'x' }) // 벽에 붙은 수납장
  fronts(k, { mat: mk('wood', '#ba956c'), hmat: DARK_METAL, x0: -w / 2 + 2.6, x1: w / 2 - 2.6, y0: sh * 0.3 + 0.6, y1: sh - 9.6, z: d / 2 - 4, cols: 1, rows: 2, kind: 'drawer' })
  k.box(cer, 0, sh - 9, 0, w, 3, d, { r: 1 })
  k.tub(cer, 0, sh - 6, 1.5, w * 0.74, d * 0.7, 6, 2.2, 8)
  k.box(cer, 0, sh - 6, 1.5, w * 0.74 - 3, 0.8, d * 0.7 - 3, { r: 0.3 })
  faucet(k, 0, sh - 6, -d / 2 + 5.5, 11, 9)
  const mw = w * 0.86, my = sh + 9, mh = h - my
  k.box(mk('paint', '#2d3134'), 0, my, -d / 2 + 0.8, mw, mh, 1.4, { r: 0.6 })
  k.box(mk('mirror', '#dfe9ee'), 0, my + 1, -d / 2 + 1.7, mw - 2, mh - 2, 0.5, { r: 0.3 })
}
const bathtub: Build = (k, w, d, h, c) => {
  const cer = mk('ceramic', c)
  const rim = h - 8.6, t = Math.min(8, d * 0.11) // 물꼭지 높이만큼 테두리를 낮춘다
  k.tub(cer, 0, 0, 0, w, d, rim, t, Math.min(15, d * 0.2))
  k.box(cer, 0, rim * 0.22, 0, w - t * 2 + 1, 3, d - t * 2 + 1, { r: 1 }) // 바닥
  k.box(mk('glass', '#cfe3ea'), 0, rim * 0.22 + 2.8, 0, w - t * 2 - 1, 0.5, d - t * 2 - 1, { r: 0.2 })
  faucet(k, -w / 2 + t / 2, rim, 0, 6, t / 2 + 9, 'x')
}
const laundry = (glass: string): Build => (k, w, d, h, c) => {
  legs(k, DARK_METAL, w, d, 0, 2, 5, 1.8, 1.8)
  k.box(mk('paint', c), 0, 2, -1.5, w, h - 2, d - 3, { r: 2.6 })
  const fz = d / 2 - 2.6, r = Math.min(w, h) * 0.3, cy = h * 0.46
  k.ring(STEEL, 0, cy, fz, r, 2.1, { rx: Math.PI / 2 })
  k.cyl(mk('glass', glass), 0, cy, fz - 0.3, r - 0.6, r - 0.6, 1.6, { rx: Math.PI / 2, seg: 32 })
  k.box(mk('paint', '#dfe3e6'), 0, h - 12, fz + 0.4, w - 7, 8, 1.4, { r: 0.7 })
  k.cyl(STEEL, w / 2 - 11, h - 8, fz + 1, 2.6, 2.6, 2, { rx: Math.PI / 2 })
  k.box(mk('glass', '#1c2227'), -w / 2 + 14, h - 10.2, fz + 0.9, 14, 4.4, 0.8, { r: 0.4 })
}

const CLOTHES = ['#2f3e5c', '#d8c3a5', '#f4f1ea', '#1f1f1f', '#7a2e3a', '#5f7a8c', '#c9a14a']
const rack: Build = (k, w, d, h, c) => {
  const metal = mk('metal', lighten(c, 0.25)), px = w / 2 - 2.5
  for (const s of [-1, 1]) {
    k.box(metal, s * px, 0, 0, 3.2, 2.4, d, { r: 1.1 }) // 발
    k.cyl(metal, s * px, 2, 0, 1.5, 1.5, h - 3.5)
  }
  k.cyl(metal, 0, h - 3, 0, 1.4, 1.4, w - 3, { rz: Math.PI / 2 }) // 위 봉
  const n = Math.max(2, Math.round((w - 20) / 15)), step = (w - 24) / (n - 1), rnd = seeded(Math.round(w + h * 3))
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + 12 + i * step, len = h * (0.36 + rnd() * 0.2), top = h - 12
    k.box(DARK_METAL, x, h - 6.5, 0, 0.6, 5, 0.6, { r: 0.25 }) // 옷걸이 고리
    k.box(mk('wood', '#b9976b'), x, top - 1, 0, 1.6, 2.2, d * 0.84, { r: 0.7, grain: 'z' }) // 옷걸이
    const cloth = mk('fabric', CLOTHES[i % CLOTHES.length]), cw = 4.2 + rnd() * 2.4, cd = d * (0.76 + rnd() * 0.1)
    k.box(cloth, x, top - len, 0, cw, len - 5, cd, { r: 1.9 }) // 몸통
    k.box(cloth, x, top - 9, 0, cw * 0.9, 8.5, cd * 0.62, { r: 1.9 }) // 어깨 (위로 갈수록 좁게)
    k.box(cloth, x, top - 3.5, 0, cw * 0.8, 4, cd * 0.26, { r: 1.6 }) // 목
  }
}
const tallcab: Build = (k, w, d, h, c) => {
  const face = mk('paint', lighten(c, 0.05)), z = d / 2 - FD, x0 = -w / 2 + 0.6, x1 = w / 2 - 0.6
  const o0 = h * 0.27, o1 = h * 0.53, m1 = h * 0.72 // 아래 서랍 · 오븐 · 전자레인지 · 위 문
  k.box(mk('paint', '#34383b'), 0, 0, -3, w - 1, 9, d - 9, { r: 0.3 })
  k.box(mk('paint', c), 0, 9, -FD / 2, w, h - 9, d - FD, { r: 0.8 })
  fronts(k, { mat: face, hmat: STEEL, x0, x1, y0: 9.6, y1: o0 - 0.3, z, cols: 1, rows: 2, kind: 'drawer' })
  fronts(k, { mat: face, hmat: STEEL, x0, x1, y0: m1 + 0.3, y1: h - 0.6, z, cols: w >= 75 ? 2 : 1, rows: 1, kind: 'door', handleAt: 'low' })
  for (const [y0, y1] of [[o0, o1], [o1, m1]] as const) {
    k.box(mk('metal', '#3a3d40'), 0, y0 + 0.3, z + 0.9, w - 1.2, y1 - y0 - 0.6, 1.8, { r: 0.6 })
    k.box(mk('glass', '#17191b'), 0, y0 + 4, z + 2, w - 9, y1 - y0 - 12, 0.5, { r: 0.2 })
    k.box(STEEL, 0, y1 - 5.6, z + 2.6, w - 14, 1.3, 1.3, { r: 0.6 })
  }
}

export const HQ: Record<string, Build> = {
  bed, sofa, dining, chair, desk, table, wardrobe, bookshelf, tv, rug, plant, pendant, stool, ottoman, dresser, vanity, mirror,
  counter, upper, island, tallcab, fridge, toilet, basin, bathtub, washer: laundry('#3c4a55'), dryer: laundry('#55606a'), rack,
}
export const hasHq = (typeId: string) => typeId in HQ

// 가구 하나의 고급 모양: 재질별로 합친 도형들. 같은 종류·크기·색은 한 번만 만들어 같이 쓴다 (도형은 지우지 않고 계속 쓴다)
export type HqPart = { mat: MatKey; geo: THREE.BufferGeometry }
const cache = new Map<string, HqPart[]>()
export function hqParts(typeId: string, w: number, d: number, h: number, color: string): HqPart[] | null {
  const b = HQ[typeId]
  if (!b || !(w > 0 && d > 0 && h > 0)) return null
  const c = /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : '#b0a090'
  const key = `${typeId}|${Math.round(w)}|${Math.round(d)}|${Math.round(h)}|${c}`
  const hit = cache.get(key)
  if (hit) return hit
  const k = new Kit()
  b(k, w, d, h, c)
  const parts = k.build()
  for (const p of parts) { p.geo.userData.shared = true; p.geo.computeBoundingBox() }
  if (cache.size > 400) { for (const v of cache.values()) for (const p of v) p.geo.dispose(); cache.clear() } // 크기를 끌어 바꿀 때 한없이 쌓이지 않게
  cache.set(key, parts)
  return parts
}

// 좌우를 뒤집어도 같은 모양인지 (서랍이 한쪽에만 있는 책상, 책이 꽂힌 책장처럼 양쪽이 다르면 false). 기본 크기로 한 번만 따진다
const flipCache = new Map<string, boolean>()
export function hqFlipSame(typeId: string, w: number, d: number, h: number, color: string): boolean {
  const hit = flipCache.get(typeId)
  if (hit !== undefined) return hit
  const parts = hqParts(typeId, w, d, h, color)
  let same = true
  for (const p of parts ?? []) {
    const pos = p.geo.getAttribute('position'), key = (x: number, i: number) => `${Math.round(x * 2)},${Math.round(pos.getY(i) * 2)},${Math.round(pos.getZ(i) * 2)}`
    const have = new Set<string>()
    for (let i = 0; i < pos.count; i++) have.add(key(pos.getX(i), i))
    for (let i = 0; i < pos.count && same; i++) if (!have.has(key(-pos.getX(i), i))) same = false
    if (!same) break
  }
  flipCache.set(typeId, same)
  return same
}
