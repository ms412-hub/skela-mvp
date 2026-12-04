// 화면 쪽에서 같이 쓰는 타입
export type Sel = { kind: 'furniture' | 'wall' | 'opening' | 'camera' | 'anno'; id: string } | null
export type Tool = 'select' | 'wall' | 'room' | 'door' | 'window' | 'dim' | 'text' | 'line'
export type View = 'plan' | '3d' | 'walk' | 'cam'
export type Ref = { kind: 'furniture' | 'wall' | 'opening' | 'floor'; id: string }
