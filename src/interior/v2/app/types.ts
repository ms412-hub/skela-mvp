// 화면 쪽에서 같이 쓰는 타입
// room: 방 바닥 고르기. id는 누른 자리 "x,y" (방에는 따로 이름표가 없다)
export type Sel = { kind: 'furniture' | 'wall' | 'opening' | 'camera' | 'anno' | 'room'; id: string } | null
export type Tool = 'select' | 'wall' | 'room' | 'door' | 'window' | 'dim' | 'text' | 'line'
export type View = 'plan' | '3d' | 'walk' | 'cam'
export type Ref = { kind: 'furniture' | 'wall' | 'opening' | 'floor'; id: string }
