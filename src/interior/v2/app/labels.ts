// 화면에 보이는 이름
import { furnitureTypeV2 } from '../catalog2.ts'
import type { FurnitureV2 } from '../scene2.ts'
import type { OutFormat } from '../camera.ts'

export const fname = (f: FurnitureV2) => furnitureTypeV2(f.type)?.name ?? f.type
export const FORMAT_NAME: Record<OutFormat, string> = { png: 'PNG (컬러)', jpg: 'JPG (컬러)', line: '선화', colorline: '컬러 + 선화' }
