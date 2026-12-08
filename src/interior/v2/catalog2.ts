// v2 가구 목록: 기존 23종(catalog.ts, 수정하지 않음) + 계단 1종, 모든 종류에 분류(category)와 팩(pack) 꼬리표
// 분류와 팩은 "종류"에 붙는 정보라 배치된 가구에는 저장하지 않는다 (목록과 값이 어긋나지 않게).
import { CATALOG, type BoxSpec, type FurnitureType } from '../catalog.ts'
import { KENNEY_ITEMS } from './kenney/kenneyData.ts'
import type { ModelData, Role, Room } from './kenney/types.ts'

export type Category = 'furniture' | 'appliance' | 'lighting' | 'decor' | 'architecture'
// 팩: core_free = 우리가 상자로 만든 기본 가구, kenney = Kenney Furniture Kit(CC0) 모델. 둘 다 무료
export type Pack = 'core_free' | 'kenney'
export type { Room } from './kenney/types.ts'
// rooms: 어느 공간에 쓰는지(모아보기 필터), tags: 찾기 말, model: 3D 화면에 그리는 모델(없으면 상자로 그린다)
export type FurnitureTypeV2 = FurnitureType & { category: Category; pack: Pack; rooms: Room[]; tags?: string; model?: ModelData; role?: Role; seat?: number; src?: string }

export const CATEGORY_NAME: Record<Category, string> = { furniture: '가구', appliance: '가전', lighting: '조명', decor: '장식', architecture: '건축' }
export const ROOM_NAME: Record<Room, string> = { bedroom: '침실', living: '거실', kitchen: '주방·식당', bath: '욕실', study: '서재', laundry: '세탁실', dress: '드레스룸', entry: '현관', etc: '기타' }
export const ROOM_ORDER: Room[] = ['bedroom', 'living', 'kitchen', 'bath', 'study', 'laundry', 'dress', 'entry', 'etc']
export const PACK_NAME: Record<Pack, string> = { core_free: '기본 (상자)', kenney: 'Kenney (CC0)' }

// 기본 가구의 공간
const ROOMS: Record<string, Room[]> = {
  bed: ['bedroom'], sofa: ['living'], dining: ['kitchen'], chair: ['kitchen', 'study'], desk: ['study'], wardrobe: ['bedroom', 'dress'],
  bookshelf: ['study', 'living'], table: ['living'], counter: ['kitchen'], upper: ['kitchen'], island: ['kitchen'], stool: ['kitchen'],
  toilet: ['bath'], basin: ['bath'], bathtub: ['bath'], fridge: ['kitchen'], tv: ['living'], tallcab: ['kitchen'],
  pendant: ['living', 'kitchen', 'bedroom'], rug: ['living', 'bedroom'], plant: ['living'],
  tile: ['etc'], floortile: ['etc'], stairs: ['etc'], stairsdown: ['etc'],
  washer: ['laundry'], dryer: ['laundry'], rack: ['dress'], vanity: ['dress', 'bedroom'], dresser: ['dress'], ottoman: ['dress', 'living'], mirror: ['dress', 'entry'],
}
// 기본 가구의 찾기 말 (영어 이름도 같이)
const TAGS: Record<string, string> = {
  bed: 'bed 침대', sofa: 'sofa 소파', dining: 'dining table 식탁 테이블', chair: 'chair 의자', desk: 'desk 책상', wardrobe: 'wardrobe 옷장 붙박이',
  bookshelf: 'shelf 책장 선반', table: 'table 탁자 좌탁', counter: 'counter 조리대 싱크대', upper: 'upper 상부장 찬장', island: 'island 아일랜드',
  stool: 'stool 스툴 바', toilet: 'toilet 변기', basin: 'sink 세면대', bathtub: 'bathtub 욕조', fridge: 'fridge 냉장고', tv: 'tv 티비 텔레비전',
  tallcab: 'tall cabinet 키큰장', pendant: 'lamp 조명 펜던트', rug: 'rug 러그 카펫', plant: 'plant 화분 식물', tile: 'tile 타일 벽', floortile: 'floor tile 바닥 타일',
  stairs: 'stairs 계단', stairsdown: 'stairs 계단 지하', washer: 'washer 세탁기', dryer: 'dryer 건조기', rack: 'rack 행거 옷걸이', vanity: 'vanity 화장대',
  dresser: 'dresser 서랍장', ottoman: 'ottoman 벤치 스툴', mirror: 'mirror 거울',
}

const CATEGORY: Record<string, Category> = {
  bed: 'furniture', sofa: 'furniture', dining: 'furniture', chair: 'furniture', desk: 'furniture', wardrobe: 'furniture',
  bookshelf: 'furniture', table: 'furniture', counter: 'furniture', upper: 'furniture', island: 'furniture', stool: 'furniture',
  toilet: 'furniture', basin: 'furniture', bathtub: 'furniture',
  fridge: 'appliance', tv: 'appliance', tallcab: 'appliance',
  pendant: 'lighting',
  rug: 'decor', plant: 'decor',
  tile: 'architecture', floortile: 'architecture', stairs: 'architecture', stairsdown: 'architecture',
  washer: 'appliance', dryer: 'appliance', rack: 'furniture', vanity: 'furniture', dresser: 'furniture', ottoman: 'furniture', mirror: 'decor',
}

// 계단: 위치 표시용 (층을 뚫지 않는다). 13단, 벽 높이 250cm에 맞춘다. 앞(+z)에서 올라가 뒤(-z)가 가장 높다.
//  - 흰 챌판(단 덩어리) + 앞으로 살짝 튀어나온 나무 디딤판 → 실제 계단처럼 두 가지 색
//  - 오른쪽(+x)에 계단 모양을 따라 오르는 흰 난간벽 (높이 = 디딤판 + 85cm, 벽 높이 넘지 않음)
const STEPS = 13
const RISE = 250 / STEPS, RUN = 20
const stairBoxes: BoxSpec[] = []
for (let i = 0; i < STEPS; i++) {
  const z = 130 - RUN / 2 - i * RUN, top = RISE * (i + 1)
  stairBoxes.push({ x: -3, z, y: 0, w: 94, d: RUN, h: top - 3, color: '#efe9df' }) // 챌판(단 몸통)
  stairBoxes.push({ x: -3, z: z + 1.5, y: top - 3, w: 94, d: RUN + 3, h: 3 }) // 디딤판 (앞으로 1.5cm)
  stairBoxes.push({ x: 47, z, y: 0, w: 6, d: RUN, h: Math.min(250, top + 85), color: '#f6f2ea' }) // 난간벽
}
export const STAIRS: FurnitureType = { id: 'stairs', name: '계단', w: 100, d: 266, h: 250, color: '#a9784e', boxes: stairBoxes }

// 내려가는 계단: 앞(+z)이 바닥 높이, 뒤(-z)로 갈수록 아래층(-250cm)까지 내려간다. 이 자리 바닥은 뚫린다(scene2.ts).
//  - 단은 아래층 바닥(-250)부터 채운 덩어리 + 나무 디딤판, 양옆·뒤는 흰 계단실 벽
//  - 바닥 위에는 오른쪽(+x)과 뒤쪽에 높이 90cm 흰 난간 (왼쪽은 오르는 계단 난간이 막는다)
const downBoxes: BoxSpec[] = []
for (let i = 0; i < STEPS; i++) {
  const z = 130 - RUN / 2 - i * RUN, top = -RISE * (i + 1)
  if (top - 3 > -250) downBoxes.push({ x: 0, z, y: -250, w: 92, d: RUN, h: top - 3 + 250, color: '#efe9df' })
  downBoxes.push({ x: 0, z: z + 1.5, y: top - 3, w: 92, d: RUN + 3, h: 3 })
}
downBoxes.push({ x: -48, z: 0, y: -250, w: 4, d: 266, h: 250, color: '#f6f2ea' }) // 왼쪽 계단실 벽
downBoxes.push({ x: 48, z: 0, y: -250, w: 4, d: 266, h: 250, color: '#f6f2ea' }) // 오른쪽 계단실 벽
downBoxes.push({ x: 0, z: -131, y: -250, w: 92, d: 4, h: 250, color: '#f6f2ea' }) // 뒤 계단실 벽
downBoxes.push({ x: 47, z: 0, y: 0, w: 6, d: 266, h: 90, color: '#f6f2ea' }) // 오른쪽 난간
downBoxes.push({ x: -1, z: -130, y: 0, w: 90, d: 6, h: 90, color: '#f6f2ea' }) // 뒤 난간
export const STAIRS_DOWN: FurnitureType = { id: 'stairsdown', name: '내려가는 계단', w: 100, d: 266, h: 250, color: '#a9784e', boxes: downBoxes }

// 드레스룸 가구 (v2 전용)
const CLOTHES = ['#2f3e5c', '#d8c3a5', '#f4f1ea', '#1f1f1f', '#7a2e3a', '#5f7a8c', '#c9a14a']
export const DRESSING: FurnitureType[] = [
  // 옷 행거: 양쪽 기둥 + 위 봉 + 걸린 옷 7벌 (옆에서 보면 얇은 판)
  { id: 'rack', name: '옷 행거', w: 120, d: 50, h: 170, color: '#3a3a3a', boxes: [
    { x: -58, z: 0, y: 0, w: 4, d: 50, h: 3 }, { x: 58, z: 0, y: 0, w: 4, d: 50, h: 3 },
    { x: -58, z: 0, y: 3, w: 4, d: 4, h: 167 }, { x: 58, z: 0, y: 3, w: 4, d: 4, h: 167 },
    { x: 0, z: 0, y: 164, w: 112, d: 3, h: 3 },
    ...CLOTHES.map((color, i): BoxSpec => ({ x: -45 + i * 15, z: 0, y: 70, w: 6, d: 44, h: 92, color })),
  ] },
  { id: 'mirror', name: '전신 거울', w: 60, d: 8, h: 180, color: '#c8a46e', boxes: [
    { x: 0, z: 0, y: 0, w: 60, d: 8, h: 180 },
    { x: 0, z: 3, y: 6, w: 52, d: 2, h: 168, color: '#cfe0e8' },
  ] },
  { id: 'vanity', name: '화장대', w: 90, d: 45, h: 150, color: '#f2ece2', boxes: [
    { x: 0, z: 0, y: 0, w: 90, d: 45, h: 75 },
    { x: 0, z: 21, y: 50, w: 80, d: 2, h: 1, color: '#bdb3a2' },
    { x: 0, z: -18, y: 75, w: 64, d: 6, h: 72, color: '#c8a46e' },
    { x: 0, z: -15, y: 79, w: 56, d: 1, h: 64, color: '#cfe0e8' },
  ] },
  { id: 'dresser', name: '아일랜드 서랍장', w: 120, d: 60, h: 90, color: '#efe7da', boxes: [
    { x: 0, z: 0, y: 0, w: 120, d: 60, h: 86 },
    { x: 0, z: 0, y: 86, w: 120, d: 60, h: 4, color: '#8a6a4a' },
    { x: 0, z: 29, y: 30, w: 110, d: 2, h: 1, color: '#bdb3a2' }, { x: 0, z: 29, y: 58, w: 110, d: 2, h: 1, color: '#bdb3a2' },
    { x: 0, z: -29, y: 30, w: 110, d: 2, h: 1, color: '#bdb3a2' }, { x: 0, z: -29, y: 58, w: 110, d: 2, h: 1, color: '#bdb3a2' },
  ] },
  { id: 'ottoman', name: '벤치 스툴', w: 80, d: 40, h: 45, color: '#b9a7c9', boxes: [
    { x: -36, z: -16, y: 0, w: 4, d: 4, h: 10, color: '#8a6a4a' }, { x: 36, z: -16, y: 0, w: 4, d: 4, h: 10, color: '#8a6a4a' },
    { x: -36, z: 16, y: 0, w: 4, d: 4, h: 10, color: '#8a6a4a' }, { x: 36, z: 16, y: 0, w: 4, d: 4, h: 10, color: '#8a6a4a' },
    { x: 0, z: 0, y: 10, w: 80, d: 40, h: 35 },
  ] },
]

// 세탁실 가전 (v2 전용): 앞면 +z에 동그란 유리문(네모로 단순화)과 위쪽 조작판
const laundry = (id: string, name: string, body: string, glass: string): FurnitureType => ({ id, name, w: 60, d: 60, h: 85, color: body, boxes: [
  { x: 0, z: 0, y: 0, w: 60, d: 60, h: 85 },
  { x: 0, z: 29, y: 26, w: 38, d: 2, h: 38, color: '#9aa3a8' },
  { x: 0, z: 29, y: 29, w: 30, d: 2, h: 32, color: glass },
  { x: 0, z: 28, y: 72, w: 54, d: 4, h: 9, color: '#d6dbde' },
] })
export const LAUNDRY: FurnitureType[] = [laundry('washer', '세탁기', '#f4f5f6', '#3c4a55'), laundry('dryer', '건조기', '#eceef0', '#55606a')]

const CORE: FurnitureTypeV2[] = [...CATALOG, STAIRS, STAIRS_DOWN, ...DRESSING, ...LAUNDRY].map((t) => ({ ...t, category: CATEGORY[t.id] ?? 'furniture', pack: 'core_free' as const, rooms: ROOMS[t.id] ?? ['etc'], tags: TAGS[t.id] ?? '' }))
const KENNEY: FurnitureTypeV2[] = KENNEY_ITEMS.map((k) => ({ id: k.id, name: k.name, w: k.w, d: k.d, h: k.h, color: k.color, boxes: k.boxes, category: k.category, pack: 'kenney' as const, rooms: k.rooms, tags: `${k.tags} ${k.src}`, model: k.model, role: k.role, seat: k.seat, src: k.src }))
export const CATALOG_V2: FurnitureTypeV2[] = [...CORE, ...KENNEY]
export const MAX_TYPES = 200
const BY_ID = new Map(CATALOG_V2.map((t) => [t.id, t]))
export const furnitureTypeV2 = (id: string) => BY_ID.get(id)
// 역할로 묶은 Kenney 가구 (벽에 붙는 것, 의자, 탁자, 바닥 깔개)
export const kenneyWithRole = (r: Role) => KENNEY.filter((t) => t.role === r).map((t) => t.id)

// 찾기: 띄어쓰기로 나눈 말이 모두 맞아야 한다 (대소문자 무시).
//  - 이름·찾기 말·영어 이름은 일부만 맞아도 된다 ("침대" → "더블 침대")
//  - 분류·공간 이름은 낱말이 통째로 같을 때만 ("조명", "주방"은 되고, "장"이 "장식"에 걸리지는 않는다)
const HAY = new Map(CATALOG_V2.map((t) => [t.id, `${t.name} ${t.tags ?? ''} ${t.id}`.toLowerCase()]))
const WORDS = new Map(CATALOG_V2.map((t) => [t.id, new Set([CATEGORY_NAME[t.category], ...t.rooms.flatMap((r) => ROOM_NAME[r].split('·'))])]))
export function matchType(t: FurnitureTypeV2, q: string): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const hay = HAY.get(t.id) ?? '', set = WORDS.get(t.id)
  return words.every((w) => hay.includes(w) || !!set?.has(w))
}
