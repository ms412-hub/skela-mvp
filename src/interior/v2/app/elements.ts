// 화면 뼈대를 붙이고 자주 쓰는 요소를 찾아 둔다
import { layoutHtml } from './layout.ts'
import { $ } from './dom.ts'

/* ───── 화면 뼈대 ───── */
export const root = document.getElementById('room-app') as HTMLElement
root.innerHTML = layoutHtml()
export const viewEl = $('rs-view'), hintEl = $('rs-hint'), measureEl = $('rs-measure'), padEl = $('rs-pad'), crossEl = $('rs-cross'), targetEl = $('rs-target'), fsEl = $('rs-fs'), fpsEl = $('rs-fps'), faceEl = $('rs-facehouse'), cornerEl = $('rs-corner')
export const previewEl = $('rs-preview'), frameEl = $('rs-frame'), fadeEl = $('rs-fade')
