// 앱 상태를 한 곳에 모은다. 화면 모듈들은 이 S를 읽고 바꾼다.
import type * as THREE from 'three'
import type { Plan, Vec } from '../../Plan.ts'
import * as PR from '../project.ts'
import { sampleProject } from '../sample.ts'
import type { VCamera } from '../camera.ts'
import type { Sel, Tool, View } from './types.ts'
import type { WallFade, DoorLeaf } from './sceneBoxes.ts'
import type { Solid } from '../arrival.ts'
import { STORE_KEY, coarse } from './config.ts'

function loadSaved(): PR.Project | null {
  try { const raw = localStorage.getItem(STORE_KEY); return raw ? PR.fromAnyFile(JSON.parse(raw)).project : null } catch { return null }
}
const project0: PR.Project = loadSaved() ?? sampleProject()

export const S = {
  /* 편집 대상 */
  project: project0,
  plan: PR.currentFloor(project0).plan as Plan,
  sel: null as Sel,
  tool: 'select' as Tool,
  view: '3d' as View,
  stack: false, // 전체 층 쌓아 보기 (보기 전용)
  gizmoMode: 'translate' as 'translate' | 'rotate',
  gizmoOn: !coarse,
  wallStart: null as Vec | null,
  camView: null as string | null, // 'cam' 보기에서 보는 가상 카메라 id
  /* 장면 */
  camera: null as unknown as THREE.Camera, // 지금 그리는 편집 카메라 (scene.ts가 채움)
  wallFades: [] as WallFade[],
  wallSolids: [] as Solid[],
  doorLeaves: [] as DoorLeaf[],
  /* 가상 카메라 */
  camDraft: null as VCamera | null, // 끄는 중인 임시 카메라
  previewOn: true, // 카메라를 골랐을 때 미리보기 창을 띄울지 (끄기는 카메라 삭제가 아니다)
  camIcons: true, // 화면에 카메라 모양(몸통·시야·보는 점)을 그릴지
  pilot: null as VCamera | null,
  pilotDirty: false,
  pilotTimer: 0,
  lastShot: null as { blob: Blob; name: string; url: string } | null,
  chipTimer: 0,
  /* 입력 */
  down: null as { x: number; y: number } | null,
  drag: null as { id: string; ox: number; oy: number; moved: boolean } | null,
  look: null as { x: number; y: number } | null,
  camDrag: null as { id: string; part: 'body' | 'target'; start: VCamera; moved: boolean } | null,
  // 오른쪽 버튼 끌기: 고른 카메라를 마우스로 돌리거나(Shift: 옮기기)
  camRight: null as { id: string; start: VCamera; x0: number; y0: number; slide: boolean; pitch: boolean; g0: Vec | null; a0: number | null; moved: boolean } | null,
  /* 걷기 */
  yaw: 0,
  pitch: 0,
  lookDX: 0, // 아직 반영하지 않은 마우스 움직임(픽셀)
  lookDY: 0,
  seated: null as { x: number; z: number; yaw: number; pitch: number; eye: number } | null, // 앉기·눕기 전에 서 있던 자리
  lastAim: '',
  aimTick: 0,
  floorH: 0, // 계단 위 눈높이 보정
  arriveFade: 0,
  /* 화면 */
  fpsOn: false,
  fpsN: 0,
  fpsT: 0,
  fpsWorst: 0,
}
export type AppState = typeof S
