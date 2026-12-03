// 카메라 위치 확인 · 관리 창 (모든 카메라를 한 곳에서)
import { PRESETS } from '../camera.ts'
import type * as PR from '../project.ts'
import { esc, modal } from './dom.ts'

export type CamMgrCtx = {
  project: () => PR.Project
  floorName: (id: string) => string
  camIcons: () => boolean
  setCamIcons: (on: boolean) => void
  deleteCamera: (id: string) => void // 고른 카메라면 고르기도 푼다
  showCamera: (id: string) => void // 그 층·3D 보기로 가서 카메라 모양을 보여준다
  lookCamera: (id: string) => void // 카메라로 보기
}

export function openCamManager(ctx: CamMgrCtx) {
  const rows = () => ctx.project().cameras.map((c) => `<tr><td><b>${esc(c.name)}</b></td><td>${esc(ctx.floorName(c.floorId))}</td><td>${PRESETS[c.preset].label}</td><td>${c.aspect}</td>` +
    `<td class="rs-cm-act"><button class="rs-btn" data-cm="show:${c.id}" title="그 층으로 가서 3D 화면에 카메라 모양을 보여줘요">위치 보기</button><button class="rs-btn" data-cm="look:${c.id}" title="이 카메라가 찍을 화면을 봐요">카메라로 보기</button><button class="rs-btn danger" data-cm="del:${c.id}">삭제</button></td></tr>`).join('')
  const draw = () => {
    const byFloor = ctx.project().floors.map((f) => `${esc(f.name)} ${ctx.project().cameras.filter((c) => c.floorId === f.id).length}개`).join(' · ')
    body.innerHTML = ctx.project().cameras.length
      ? `<p class="rs-note">${ctx.project().cameras.length}개 카메라 · ${byFloor}</p><div class="rs-cm-wrap"><table class="rs-cm"><thead><tr><th>이름</th><th>층</th><th>종류</th><th>비율</th><th></th></tr></thead><tbody>${rows()}</tbody></table></div>`
      : '<p class="rs-note">아직 카메라가 없어요. 왼쪽 카메라 칸의 + 버튼으로 만들어요.</p>'
  }
  const { el, close } = modal(`<h3>카메라 위치 확인 · 관리</h3>
    <p class="rs-note">카메라는 이미지로 내보낼 <b>시점</b>이에요. 여기서 모든 카메라가 어느 층 어디를 찍는지 보고, 위치를 확인하거나 삭제해요. 자리를 바꾸려면 3D 화면의 카메라 몸통을 끌어요.</p>
    <div id="cm-body"></div>
    <div class="rs-row"><label class="rs-check"><input type="checkbox" id="cm-icons" ${ctx.camIcons() ? 'checked' : ''}> 화면에 카메라 모양 표시</label><span class="rs-spacer"></span><button class="rs-btn" id="cm-close">닫기</button></div>`)
  const body = el.querySelector('#cm-body') as HTMLElement
  draw()
  el.querySelector('#cm-close')?.addEventListener('click', close)
  el.querySelector('#cm-icons')?.addEventListener('change', (e) => { ctx.setCamIcons((e.target as HTMLInputElement).checked) })
  body.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-cm]')
    if (!b) return
    const [what, id] = (b.dataset.cm as string).split(':')
    if (what === 'del') { ctx.deleteCamera(id); draw(); return }
    close()
    if (what === 'show') { ctx.showCamera(id); return }
    if (what === 'look') ctx.lookCamera(id)
  })
}
