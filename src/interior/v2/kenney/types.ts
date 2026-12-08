// Kenney 가구 데이터 모양 (kenneyData.ts 는 자동 생성)
import type { BoxSpec } from '../../catalog.ts'

export type Room = 'bedroom' | 'living' | 'kitchen' | 'bath' | 'study' | 'laundry' | 'dress' | 'entry' | 'etc'
export type Role = 'wall' | 'seat' | 'table' | 'floor' | ''
export type ModelPart = { color: string; idx: string } // 재질 색 + 삼각형 번호(Uint16, base64)
export type ModelData = { pos: string; parts: ModelPart[]; tris: number } // 점(0.1cm Int16, base64)
export type KenneyItem = {
  id: string; src: string; name: string; category: 'furniture' | 'appliance' | 'lighting' | 'decor' | 'architecture'
  rooms: Room[]; role: Role; seat: number; tags: string
  w: number; d: number; h: number; color: string; boxes: BoxSpec[]; model: ModelData
}
