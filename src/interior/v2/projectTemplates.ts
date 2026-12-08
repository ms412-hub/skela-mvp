// 건물 템플릿: 새 건물을 만들 때 고르는 시작점 (화면 없는 순수 계산, 단위 cm)
// 아파트형은 기존 예시·방 템플릿을 쓰고, 주택형은 여기서 층마다 직접 그린다.
import type { Plan } from '../Plan.ts'
import * as P from '../Plan.ts'
import { findTemplate } from '../templates.ts'
import { furnitureTypeV2 } from './catalog2.ts'
import * as PR from './project.ts'
import { sampleProject } from './sample.ts'
import { snapToWall } from './placement.ts'

export type BuildingKind = 'apartment' | 'house'
export type BuildingTemplate = { id: string; kind: BuildingKind; name: string; desc: string; build: () => PR.Project }

// 네 모서리를 시계 방향으로 이어 직사각형을 만든다. 벽 id는 위→오른쪽→아래→왼쪽 순서(wall1~wall4)
function rect(p: Plan, x0: number, y0: number, x1: number, y1: number): Plan {
  p = P.addWall(p, { x: x0, y: y0 }, { x: x1, y: y0 })
  p = P.addWall(p, { x: x1, y: y0 }, { x: x1, y: y1 })
  p = P.addWall(p, { x: x1, y: y1 }, { x: x0, y: y1 })
  return P.addWall(p, { x: x0, y: y1 }, { x: x0, y: y0 })
}
const wall = (p: Plan, ax: number, ay: number, bx: number, by: number) => P.addWall(p, { x: ax, y: ay }, { x: bx, y: by })
// 가구 놓기. rot: 0 = 앞이 아래(+y)를 봄(위쪽 벽에 붙임), 90 = 앞이 왼쪽(오른쪽 벽에 붙임), 180 = 앞이 위(아래 벽), 270 = 앞이 오른쪽(왼쪽 벽)
function put(p: Plan, type: string, x: number, y: number, rot = 0, size?: { w?: number; d?: number }): Plan {
  const t = furnitureTypeV2(type)
  if (!t) return p
  p = P.addFurniture(p, type, x, y, t)
  const id = p.furniture[p.furniture.length - 1].id
  if (rot || size) p = P.updateFurniture(p, id, { rot, ...size })
  // 벽 가까이 둔 가구는 뒷면이 벽에 딱 붙게 맞춘다(벽 속으로 파고들지 않게)
  const f = p.furniture[p.furniture.length - 1], sn = snapToWall(p, f)
  return sn === f ? p : P.updateFurniture(p, id, { x: sn.x, y: sn.y, rot: sn.rot })
}
// 욕실 한 칸 (0..250 × 0..250, 왼쪽 위 모서리). 문은 오른쪽 칸막이 벽에
function bathCorner(p: Plan): Plan {
  p = wall(p, 250, 0, 250, 250) // 욕실 오른쪽 벽
  const right = p.walls[p.walls.length - 1].id
  p = wall(p, 0, 250, 250, 250) // 욕실 아래 벽
  p = P.addOpening(p, right, 0.72, 'door')
  p = put(p, 'tile', 125, 125, 0, { w: 240, d: 240 })
  p = put(p, 'toilet', 40, 34)
  p = put(p, 'bathtub', 165, 40)
  return put(p, 'basin', 23, 190, 270)
}
const named = (p: Plan, name: string, floorColor: string, wallColor: string): Plan => ({ ...p, name, floorColor, wallColor })

// 단독주택 1층: 12 × 9 m. 왼쪽 거실·주방(욕실 한 칸), 오른쪽 침실 둘. 현관은 아래쪽
function house1(): PR.Project {
  let p = named(P.emptyPlan(), '1F', '#b48a5c', '#f2ede4')
  p = rect(p, 0, 0, 1200, 900)
  p = wall(p, 700, 0, 700, 900) // wall5: 거실 | 침실
  p = wall(p, 700, 450, 1200, 450) // wall6: 침실1 | 침실2
  p = P.addOpening(p, 'wall3', (1200 - 380) / 1200, 'door') // 현관 (아래 벽, x≈380)
  p = P.addOpening(p, 'wall5', 0.24, 'door') // 침실1
  p = P.addOpening(p, 'wall5', 0.74, 'door') // 침실2
  p = P.addOpening(p, 'wall1', 0.4, 'window')
  p = P.addOpening(p, 'wall1', 0.8, 'window')
  p = P.addOpening(p, 'wall2', 0.75, 'window')
  p = P.addOpening(p, 'wall3', 0.17, 'window')
  p = P.addOpening(p, 'wall4', 0.42, 'window')
  p = bathCorner(p)
  // 거실·주방
  p = put(p, 'tv', 480, 22)
  p = put(p, 'rug', 480, 190)
  p = put(p, 'table', 480, 185)
  p = put(p, 'sofa', 480, 300, 180)
  p = put(p, 'counter', 32, 560, 270)
  p = put(p, 'fridge', 40, 735, 270)
  p = put(p, 'dining', 260, 560)
  p = put(p, 'chair', 230, 505); p = put(p, 'chair', 290, 505)
  p = put(p, 'chair', 230, 615, 180); p = put(p, 'chair', 290, 615, 180)
  p = put(p, 'plant', 650, 860)
  // 침실1 (위), 침실2 (아래)
  p = put(p, 'bed', 950, 105)
  p = put(p, 'wardrobe', 1170, 330, 90)
  p = put(p, 'bed', 950, 795, 180)
  p = put(p, 'desk', 1168, 560, 90)
  p = put(p, 'chair', 1110, 560, 270)
  const pr = PR.newProject(p, '단독주택 (1층)')
  return { ...pr, roof: { kind: 'gable', color: '#7d4a3a' }, exteriorColor: '#efe8dc' }
}

// 단독주택 2층: 10 × 8 m. 1층 거실·주방·욕실·계단, 2층 침실 둘·욕실. 현관은 1층 아래쪽
function house2(): PR.Project {
  let f1 = named(P.emptyPlan(), '1F', '#b48a5c', '#f2ede4')
  f1 = rect(f1, 0, 0, 1000, 800)
  f1 = P.addOpening(f1, 'wall3', 0.5, 'door') // 현관 (아래 벽 가운데)
  f1 = P.addOpening(f1, 'wall1', 0.75, 'window')
  f1 = P.addOpening(f1, 'wall2', 0.5, 'window')
  f1 = P.addOpening(f1, 'wall4', 0.35, 'window')
  f1 = bathCorner(f1)
  f1 = put(f1, 'stairs', 400, 140) // 위쪽 벽을 따라 위로 오른다
  f1 = put(f1, 'tv', 978, 450, 90)
  f1 = put(f1, 'rug', 830, 450, 90)
  f1 = put(f1, 'sofa', 720, 450, 270)
  f1 = put(f1, 'counter', 32, 560, 270)
  f1 = put(f1, 'fridge', 40, 730, 270)
  f1 = put(f1, 'dining', 260, 560)
  f1 = put(f1, 'chair', 230, 505); f1 = put(f1, 'chair', 290, 505)
  f1 = put(f1, 'chair', 230, 615, 180); f1 = put(f1, 'chair', 290, 615, 180)
  f1 = put(f1, 'plant', 960, 760)

  let f2 = named(P.emptyPlan(), '2F', '#c4a07a', '#f6f1e8')
  f2 = rect(f2, 0, 0, 1000, 800)
  f2 = wall(f2, 550, 0, 550, 450) // wall5: 계단 홀 | 침실1
  f2 = wall(f2, 0, 450, 1000, 450) // wall6: 위 | 침실2
  f2 = P.addOpening(f2, 'wall5', 0.84, 'door')
  f2 = P.addOpening(f2, 'wall6', 0.62, 'door')
  f2 = P.addOpening(f2, 'wall1', 0.78, 'window')
  f2 = P.addOpening(f2, 'wall2', 0.3, 'window')
  f2 = P.addOpening(f2, 'wall3', 0.25, 'window')
  f2 = P.addOpening(f2, 'wall3', 0.75, 'window')
  f2 = P.addOpening(f2, 'wall4', 0.3, 'window')
  f2 = bathCorner(f2)
  f2 = put(f2, 'stairsdown', 400, 140) // 1층 계단과 같은 자리
  f2 = put(f2, 'bed', 775, 105)
  f2 = put(f2, 'wardrobe', 970, 330, 90)
  f2 = put(f2, 'bed', 200, 695, 180)
  f2 = put(f2, 'desk', 800, 770, 180)
  f2 = put(f2, 'chair', 800, 712)
  f2 = put(f2, 'plant', 520, 400)

  let pr = PR.newProject(f1, '단독주택 (2층)')
  pr = PR.addFloor(pr)
  const id = pr.floors[1].id
  pr = PR.setFloorPlan(pr, id, f2)
  pr = PR.renameFloor(pr, id, '2F')
  return { ...pr, currentFloorId: pr.floors[0].id, roof: { kind: 'gable', color: '#5b4a42' }, exteriorColor: '#e9e2d6' }
}

function onePlan(templateId: string, name: string): PR.Project {
  const t = findTemplate(templateId)!
  return PR.newProject({ ...t.build(), name: '1F' }, name)
}

export const BUILDING_TEMPLATES: BuildingTemplate[] = [
  { id: 'blank', kind: 'house', name: '빈 땅에서 시작', desc: '아무것도 없어요 · 벽·방을 처음부터 직접 그려요', build: () => PR.newProject({ ...P.emptyPlan(), name: '1F' }, '새 건물') },
  { id: 'apt-sample', kind: 'apartment', name: '아파트 예시 (4층)', desc: '복도형 64평 · 층마다 다른 쓰임새 · 카메라 3대', build: sampleProject },
  { id: 'apt-three', kind: 'apartment', name: '쓰리룸 아파트 (한 층)', desc: '12 × 9 m · 방 3, 거실, 주방', build: () => onePlan('apartment', '쓰리룸 아파트') },
  { id: 'house-1', kind: 'house', name: '단독주택 (1층)', desc: '12 × 9 m · 거실·주방, 침실 2, 욕실 · 박공지붕', build: house1 },
  { id: 'house-2', kind: 'house', name: '단독주택 (2층)', desc: '10 × 8 m · 1층 거실·주방, 2층 침실 2 · 계단 · 박공지붕', build: house2 },
  { id: 'empty', kind: 'apartment', name: '빈 방에서 시작', desc: '5 × 4 m · 벽을 직접 그려요', build: () => onePlan('empty', '새 건물') },
]
export const findBuildingTemplate = (id: string) => BUILDING_TEMPLATES.find((t) => t.id === id)
