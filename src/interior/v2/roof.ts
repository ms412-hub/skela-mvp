// 지붕 치수 (화면 없는 순수 계산, 단위 cm). 맨 위층 바깥 크기를 덮는다.
export type RoofKind = 'none' | 'flat' | 'gable'
export type Roof = { kind: RoofKind; color: string }
export const ROOF_KINDS: { id: RoofKind; label: string }[] = [
  { id: 'none', label: '없음' }, { id: 'flat', label: '평지붕' }, { id: 'gable', label: '박공지붕 (세모)' },
]
export const ROOF_PITCH_DEG = 30 // 박공지붕 기울기
export const ROOF_OVERHANG = 40 // 박공지붕 처마: 벽 밖으로 나오는 길이
export const FLAT = { thick: 20, parapet: 60, parapetThick: 15 } // 평지붕 판 두께, 난간 높이·두께

type Bounds = { x0: number; y0: number; x1: number; y1: number }
// 박공지붕: 긴 쪽을 따라 용마루(꼭대기 선)가 지나간다
export function gableDims(b: Bounds) {
  const w = b.x1 - b.x0, d = b.y1 - b.y0
  const alongX = w >= d // 용마루가 x 방향인지
  const len = (alongX ? w : d) + ROOF_OVERHANG * 2 // 용마루 방향 길이(처마 포함)
  const half = (alongX ? d : w) / 2 + ROOF_OVERHANG // 용마루에서 처마 끝까지 수평 거리
  const rise = half * Math.tan((ROOF_PITCH_DEG * Math.PI) / 180) // 용마루 높이(처마 끝 기준)
  // 처마 끝은 벽 위보다 ROOF_OVERHANG만큼 바깥에 있으므로, 벽 위(벽 높이)에서는 지붕이 그만큼 높다. 처마 끝을 벽 위보다 조금 낮춘다
  const eaveDrop = ROOF_OVERHANG * Math.tan((ROOF_PITCH_DEG * Math.PI) / 180)
  return { cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, alongX, len, half, rise, eaveDrop }
}
export function sanitizeRoof(v: unknown): Roof | undefined {
  const r = v as { kind?: unknown; color?: unknown } | null
  if (!r || typeof r !== 'object') return undefined
  if (r.kind !== 'none' && r.kind !== 'flat' && r.kind !== 'gable') return undefined
  const color = typeof r.color === 'string' && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : '#6b4a3a'
  return { kind: r.kind, color }
}
