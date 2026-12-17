// 기본 가구(우리가 상자로 만든 종류)에 빌려 입히는 Kenney 모델 (CC0).
// "보통" 모양에서만 쓴다. 충돌·자리·도면은 그대로 기본 가구의 상자로 계산한다.
//  - 조각(piece) 하나 = Kenney 모델 하나. box가 없으면 가구 전체 크기에 맞춘다 (Kenney 본래 크기 → 기본 가구 크기)
//  - box가 있으면 모델의 실제 크기(점 범위)를 그 상자(기본 가구 안 cm 자리)에 맞춘다: x·z는 가운데, y는 바닥
//  - tint: 가구 색으로 바꿀 모델 색. 없으면 모델의 대표 색, false면 모델 색 그대로
// 맞는 모델이 없는 종류(계단·타일·옷 행거·키큰장)는 넣지 않는다 → 상자로 보인다.
export type Piece = { k: string; x?: number; z?: number; y?: number; w?: number; d?: number; h?: number }
export type Borrow = { pieces: Piece[]; tint?: string | false }

const WOOD = '#d4a76c' // Kenney 나무색
const one = (k: string, tint?: string | false): Borrow => ({ pieces: [{ k }], tint })

export const BORROW: Record<string, Borrow> = {
  bed: one('k_bedDouble', WOOD),
  sofa: one('k_loungeSofa'),
  dining: one('k_table'),
  chair: one('k_chair'),
  desk: one('k_desk'),
  bookshelf: one('k_bookcaseOpen'),
  table: one('k_tableCoffee'),
  stool: one('k_stoolBar', WOOD),
  toilet: one('k_toilet'),
  bathtub: one('k_bathtub'),
  fridge: one('k_kitchenFridge'),
  pendant: one('k_lampSquareCeiling', false),
  rug: one('k_rugRectangle'),
  plant: one('k_pottedPlant', '#5ce09c'),
  washer: one('k_washer'),
  dryer: one('k_dryer'),
  dresser: one('k_sideTableDrawers', WOOD),
  ottoman: one('k_benchCushionLow', '#e87b4d'),
  // 옷장: 문 달린 책장 두 개를 나란히
  wardrobe: { tint: WOOD, pieces: [{ k: 'k_bookcaseClosedDoors', x: -30, w: 60 }, { k: 'k_bookcaseClosedDoors', x: 30, w: 60 }].map((p) => ({ ...p, z: 0, y: 0, d: 55, h: 200 })) },
  // 주방 조리대 240cm: 개수대 · 서랍장 · 가스레인지 (기본 상자의 개수대·화구 자리와 같은 쪽)
  counter: { tint: WOOD, pieces: [
    { k: 'k_kitchenSink', x: -80, z: 0, y: 0, w: 80, d: 60, h: 90 },
    { k: 'k_kitchenCabinetDrawer', x: 0, z: 0, y: 0, w: 80, d: 60, h: 90 },
    { k: 'k_kitchenStove', x: 80, z: 0, y: 0, w: 80, d: 60, h: 90 },
  ] },
  // 상부장 240cm: 두 칸짜리 세 개 (높이 150~220)
  upper: { tint: WOOD, pieces: [-80, 0, 80].map((x) => ({ k: 'k_kitchenCabinetUpperDouble', x, z: 0, y: 150, w: 80, d: 35, h: 70 })) },
  // 아일랜드 180cm: 하부장 두 개
  island: { tint: WOOD, pieces: [-45, 45].map((x) => ({ k: 'k_kitchenCabinet', x, z: 0, y: 0, w: 90, d: 90, h: 92 })) },
  // 세면대: 받침 세면대 + 뒤 벽 거울
  basin: { tint: false, pieces: [
    { k: 'k_bathroomSink', x: 0, z: 0, y: 0, w: 60, d: 45, h: 95 },
    { k: 'k_bathroomMirror', x: 0, z: -19, y: 100, w: 50, d: 6, h: 60 },
  ] },
  // TV장: 낮은 장 + 그 위 TV (기본 상자와 같은 자리)
  tv: { tint: WOOD, pieces: [
    { k: 'k_cabinetTelevision', x: 0, z: 0, y: 0, w: 180, d: 40, h: 45 },
    { k: 'k_televisionModern', x: 0, z: -8, y: 45, w: 140, d: 8, h: 82 },
  ] },
  // 화장대: 서랍 사이드 테이블 + 뒤 거울
  vanity: { tint: WOOD, pieces: [
    { k: 'k_sideTableDrawers', x: 0, z: 0, y: 0, w: 90, d: 45, h: 75 },
    { k: 'k_bathroomMirror', x: 0, z: -18, y: 75, w: 64, d: 6, h: 75 },
  ] },
  // 전신 거울: 욕실 거울을 바닥까지 늘린다
  mirror: { tint: WOOD, pieces: [{ k: 'k_bathroomMirror', x: 0, z: 0, y: 0, w: 60, d: 8, h: 180 }] },
}
