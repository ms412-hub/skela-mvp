// 앱 상태를 한 곳에 모은다. 화면 모듈들은 이 S를 읽고 바꾼다.
import type * as THREE from 'three'
import type { Plan, Vec } from '../../Plan.ts'
import * as PR from '../project.ts'
import { sampleProject } from '../sample.ts'
import type { VCamera } from '../camera.ts'
import type { Sel, Tool, View } from './types.ts'
import type { WallFade, DoorLeaf } from './sceneBoxes.ts'
import type { Solid } from '../arrival.ts'
import type { WalkSolid } from '../placement.ts'
import type { Section } from '../drawings.ts'
import { STORE_KEY, OLD_STORE_KEYS, coarse } from './config.ts'
import { TIMES, type TimeOfDay } from '../housing.ts'
import { browserKV, ensureLibrary, importOldSaves, loadBuilding } from '../library.ts'
import { loadDetail } from './models.ts'

// 건물 목록에서 마지막으로 열었던 건물을 연다. 목록이 처음이면 예전 한 건물 저장분(STORE_KEY)을 첫 건물로 옮긴다
export const kv = browserKV()
function legacy(): PR.Project | null {
  try { const raw = kv.get(STORE_KEY); return raw ? PR.fromAnyFile(JSON.parse(raw)).project : null } catch { return null }
}
const building0 = ensureLibrary(kv, legacy, sampleProject, 'apartment', Date.now())
// 예전 방식으로 저장해 둔 작업(건물 하나만 저장하던 칸들)이 남아 있으면 각각 따로 건물로 가져온다
export const importedOld = importOldSaves(kv, [STORE_KEY, ...OLD_STORE_KEYS], Date.now(), [STORE_KEY])
// 자동 정렬 켬/끔은 보는 사람마다의 설정이라 이 브라우저에만 기억한다
export const AUTOPLACE_KEY = 'skela-room-v2-autoplace'
// CAD 보기(평면을 CAD 도면처럼)도 보는 사람마다의 설정
export const CAD_KEY = 'archi-build-cad'
// 시간대 조명(아침·낮·저녁·밤)도 보는 사람마다의 설정 (하우징 시험판)
export const TOD_KEY = 'archi-build-tod'
function loadTod(): TimeOfDay { try { const v = localStorage.getItem(TOD_KEY); return v && v in TIMES ? (v as TimeOfDay) : 'day' } catch { return 'day' } }
function loadCad(): boolean { try { return localStorage.getItem(CAD_KEY) === 'on' } catch { return false } }
function loadAutoPlace(): boolean { try { return localStorage.getItem(AUTOPLACE_KEY) !== 'off' } catch { return true } }
const project0: PR.Project = loadBuilding(kv, building0) ?? sampleProject()

export const S = {
  /* 편집 대상 */
  buildingId: building0, // 건물 목록에서 지금 연 건물
  project: project0,
  plan: PR.currentFloor(project0).plan as Plan,
  sel: null as Sel,
  tool: 'select' as Tool,
  view: '3d' as View,
  stack: false, // 전체 층 쌓아 보기 (보기 전용)
  section: { mode: 'off', t: 0.5, flip: false } as Section, // 단면 자르기 (3D 화면, 저장하지 않는 보기 설정)
  pick: null as null | 'unfold' | 'calib', // 화면에서 고르는 중: 전개도 방 · 밑그림 두 점
  calibPts: [] as Vec[],
  gizmoMode: 'translate' as 'translate' | 'rotate',
  gizmoOn: !coarse,
  autoPlace: loadAutoPlace(), // 가구 자동 정렬(벽에 붙기·겹침 막기). 끄면 손으로 자유롭게 놓는다
  wallStart: null as Vec | null,
  roomStart: null as Vec | null, // 방 도구: 첫 모서리
  tod: loadTod(),
  detail: loadDetail(), // 가구 모양: 간단(모두 상자) · 보통(모델) · 고급(직접 만든 모양). 충돌·도면은 언제나 상자로 계산
  cad: loadCad(), // 평면 화면을 CAD 도면처럼 (어두운 바탕·치수·축선·방 이름)
  typed: '', // 벽·선·치수를 그리는 중에 숫자로 친 길이(cm)
  lastG: null as Vec | null, // 그리는 중 마지막 마우스 자리(맞춘 뒤)
  camView: null as string | null, // 'cam' 보기에서 보는 가상 카메라 id
  /* 장면 */
  camera: null as unknown as THREE.Camera, // 지금 그리는 편집 카메라 (scene.ts가 채움)
  wallFades: [] as WallFade[],
  wallSolids: [] as Solid[],
  furnSolids: [] as WalkSolid[], // 걷기에서 몸으로 막히는 가구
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
  // 가구 끌기: last = 마지막으로 겹치지 않던 자리, bad = 지금 자리가 겹치는지
  drag: null as { id: string; ox: number; oy: number; moved: boolean; last: { x: number; y: number; rot: number } | null; bad: boolean } | null,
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
