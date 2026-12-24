// 벽·바닥 재질(질감) 목록. 그림은 코드로 그린다(app/surfaceTex.ts) — 파일을 받지 않아 체험 페이지가 커지지 않고, 출처 걱정도 없다.
// 재질은 밝은 회색 무늬이고, 고른 색(바닥색·벽색)을 곱해서 칠한다. "간단" 모양에서는 무늬 없이 색만.
// 바닥 재질·실내 벽 재질은 층마다(Plan), 바깥벽 재질은 집 전체(Project)에 저장한다. 없으면 기본값.
export type FloorTex = 'plain' | 'wood' | 'tile' | 'marble' | 'carpet' | 'concrete'
export type WallTex = 'plain' | 'wallpaper' | 'brick' | 'wood' | 'concrete' | 'stone'
export type SurfaceTex = FloorTex | WallTex

export const FLOOR_TEX: { id: FloorTex; label: string }[] = [
  { id: 'wood', label: '나무 마루' }, { id: 'tile', label: '타일' }, { id: 'marble', label: '대리석' },
  { id: 'carpet', label: '카펫' }, { id: 'concrete', label: '콘크리트' }, { id: 'plain', label: '무늬 없음' },
]
export const WALL_TEX: { id: WallTex; label: string }[] = [
  { id: 'plain', label: '페인트' }, { id: 'wallpaper', label: '벽지' }, { id: 'brick', label: '벽돌' },
  { id: 'wood', label: '나무 판넬' }, { id: 'concrete', label: '콘크리트' }, { id: 'stone', label: '돌' },
]
// 방 하나만 다른 바닥: 방 안의 한 점(at, cm)으로 방을 가리킨다 (방에는 따로 이름표가 없어서). 벽을 고쳐 그 점이 방 밖이 되면 안 쓰인다
export type RoomFloor = { at: { x: number; y: number }; tex: FloorTex; color: string }
export const MAX_ROOM_FLOORS = 64
// 방 하나만 다른 벽 (그 방을 둘러싼 벽의 안쪽 면에만). 가리키는 방법은 방 바닥과 같다
export type RoomWall = { at: { x: number; y: number }; tex: WallTex; color: string }
export const DEFAULT_FLOOR_TEX: FloorTex = 'wood'
export const DEFAULT_WALL_TEX: WallTex = 'plain'

const FLOOR_IDS = new Set<string>(FLOOR_TEX.map((t) => t.id))
const WALL_IDS = new Set<string>(WALL_TEX.map((t) => t.id))
export const isFloorTex = (v: unknown): v is FloorTex => typeof v === 'string' && FLOOR_IDS.has(v)
export const isWallTex = (v: unknown): v is WallTex => typeof v === 'string' && WALL_IDS.has(v)
export const floorTexOf = (p: { floorTex?: unknown }): FloorTex => (isFloorTex(p.floorTex) ? p.floorTex : DEFAULT_FLOOR_TEX)
export const wallTexOf = (p: { wallTex?: unknown }): WallTex => (isWallTex(p.wallTex) ? p.wallTex : DEFAULT_WALL_TEX)
export const exteriorTexOf = (p: { exteriorTex?: unknown }): WallTex => (isWallTex(p.exteriorTex) ? p.exteriorTex : DEFAULT_WALL_TEX)

// 방 바닥 재질을 고를 때 같이 바꿔 주는 어울리는 색 (직접 고른 색은 그대로 둔다)
export const FLOOR_SUGGEST: Record<FloorTex, string> = {
  wood: '#b58b5a', tile: '#dcd8d0', marble: '#eeebe6', carpet: '#8d929c', concrete: '#b9b6af', plain: '#c9b9a0',
}
export const WALL_SUGGEST: Record<WallTex, string> = {
  plain: '#efebe4', wallpaper: '#ebe4d6', brick: '#b8694c', wood: '#ad7f56', concrete: '#bdbab3', stone: '#aaa294',
}
// 무늬 한 장이 실제로 덮는 크기(cm)와 재질 느낌. plain은 무늬 없음
export const TEX_INFO: Record<SurfaceTex, { size: number; rough: number; bump: number }> = {
  plain: { size: 100, rough: 0.8, bump: 0 },
  wood: { size: 160, rough: 0.55, bump: 0.6 },
  tile: { size: 120, rough: 0.3, bump: 0.8 },
  marble: { size: 240, rough: 0.2, bump: 0.15 },
  carpet: { size: 60, rough: 1, bump: 0.5 },
  concrete: { size: 200, rough: 0.9, bump: 0.35 },
  wallpaper: { size: 64, rough: 0.85, bump: 0.2 },
  brick: { size: 100, rough: 0.9, bump: 1.2 },
  stone: { size: 160, rough: 0.9, bump: 1.2 },
}

// 층 바닥·벽·바깥벽 재질을 고를 때 색: 다른 재질로 바꾸면 그 재질에 어울리는 색으로 같이 바꾼다 (같은 재질을 다시 누르면 그대로).
// 직접 고른 색은 재질을 다시 바꾸기 전까지 그대로 남고, 되돌리기로 예전 색을 되살릴 수 있다
export function pickSurface<T extends SurfaceTex>(cur: { tex: T; color: string }, tex: T, suggest: Record<T, string>): { tex: T; color: string } {
  return tex === cur.tex ? cur : { tex, color: suggest[tex] }
}
