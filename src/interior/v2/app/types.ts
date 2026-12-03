// 화면 쪽에서 같이 쓰는 타입
export type Sel = { kind: 'furniture' | 'wall' | 'opening' | 'camera'; id: string } | null
export type Tool = 'select' | 'wall' | 'door' | 'window'
export type View = 'plan' | '3d' | 'walk' | 'cam'
export type Ref = { kind: 'furniture' | 'wall' | 'opening' | 'floor'; id: string }
