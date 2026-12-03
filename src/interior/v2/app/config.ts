// 화면 설정값과 기능 스위치
// 예시 집을 바꾸면 r 번호를 올려 새 예시로 열리게 한다. 예전 칸(OLD_STORE_KEYS)의 작업은 지우지 않고 '예전 작업 불러오기'로 연다
export const STORE_KEY = 'skela-room-v2-project-r15'
export const OLD_STORE_KEYS = ['skela-room-v2-project-r14', 'skela-room-v2-project-r13', 'skela-room-v2-project-r12', 'skela-room-v2-project-r11', 'skela-room-v2-project-r10', 'skela-room-v2-project-r9', 'skela-room-v2-project-r8', 'skela-room-v2-project-r7', 'skela-room-v2-project-r6', 'skela-room-v2-project-r5', 'skela-room-v2-project-r4', 'skela-room-v2-project-r3', 'skela-room-v2-project-r2', 'skela-room-v2-project'] // 최근 것부터
export const GRID = 10, MOVE_SNAP = 5, EYE = 160, WALK_SPEED = 220 // cm/초
export const coarse = matchMedia('(pointer: coarse)').matches
// 카메라 기능(가상 카메라·미리보기·직접 조종·찰칵)을 잠시 꺼 둔다. 코드와 저장된 카메라 데이터는 그대로 두고 화면에서만 뺀다. true로 바꾸면 다시 켜진다
export const CAMERA_ENABLED = true
// 카메라 안에서 직접 조종(끌기·W A S D·확대)과 찰칵 버튼은 사용자 요청으로 뺀다. 카메라 목록·아이콘·미리보기·카메라로 보기 틀은 남긴다
export const PILOT_ENABLED = false
export const SHUTTER_ENABLED = false
// 걷기: 1층에서 집 밖으로 나갈 수 있는 거리(건물 바깥 테두리에서 cm). 넘어서 있으면 현관으로 되돌린다
export const OUT_LIMIT = 1500
