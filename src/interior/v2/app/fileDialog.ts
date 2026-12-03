// 저장 · 불러오기 창 (v1 파일은 자동 변환, 원본은 그대로)
import * as PR from '../project.ts'
import { sampleProject } from '../sample.ts'
import { OLD_STORE_KEYS } from './config.ts'
import { esc, modal, toast } from './dom.ts'

// replaceProject: 고른 것·쌓아 보기를 풀고 새 프로젝트로 바꾼 뒤(되돌리기 한 단계) 화면을 맞춘다
export type FileCtx = { project: () => PR.Project; replaceProject: (p: PR.Project) => void }

export function openFile(ctx: FileCtx) {
  const { el, close } = modal(`<h3>저장 · 불러오기</h3>
    <p class="rs-note">작업은 이 브라우저에 자동 저장돼요(기존 Skela Room과 따로). 예전 Skela Room에서 복사한 평면도도 붙여넣으면 1F로 바꿔서 열어요.</p>
    <textarea id="rs-json" spellcheck="false">${esc(JSON.stringify(PR.toProjectFile(ctx.project())))}</textarea>
    <div class="rs-row"><button class="rs-btn primary" id="rs-copy">복사</button><button class="rs-btn" id="rs-apply">붙여넣은 내용 불러오기</button><button class="rs-btn" id="rs-sample">예시 프로젝트로</button>${OLD_STORE_KEYS.some((k) => { try { return !!localStorage.getItem(k) } catch { return false } }) ? '<button class="rs-btn" id="rs-old">예전 작업 불러오기</button>' : ''}<span class="rs-spacer"></span><button class="rs-btn" id="rs-close">닫기</button></div>
    <p class="rs-err" id="rs-err" hidden></p>`)
  const ta = el.querySelector('#rs-json') as HTMLTextAreaElement
  const err = el.querySelector('#rs-err') as HTMLElement
  el.querySelector('#rs-close')?.addEventListener('click', close)
  el.querySelector('#rs-copy')?.addEventListener('click', () => navigator.clipboard.writeText(ta.value).then(() => toast('복사했어요.'), () => { ta.focus(); ta.select(); toast('선택해 두었어요. Ctrl+C로 복사하세요.') }))
  el.querySelector('#rs-old')?.addEventListener('click', () => {
    for (const k of OLD_STORE_KEYS) {
      try {
        const raw = localStorage.getItem(k)
        if (!raw) continue
        const { project: p } = PR.fromAnyFile(JSON.parse(raw))
        ctx.replaceProject(p); close()
        toast('예전 작업을 불러왔어요. 되돌리기로 예시 집으로 돌아갈 수 있어요.')
        return
      } catch { /* 다음 칸 */ }
    }
    toast('불러올 예전 작업이 없어요.')
  })
  el.querySelector('#rs-sample')?.addEventListener('click', () => { ctx.replaceProject(sampleProject()); close(); toast('예시 프로젝트를 열었어요. 되돌리기로 돌아갈 수 있어요.') })
  el.querySelector('#rs-apply')?.addEventListener('click', () => {
    try {
      const { project: p, migrated } = PR.fromAnyFile(JSON.parse(ta.value))
      ctx.replaceProject(p); close()
      toast(migrated ? `옛 형식(v1)을 1F로 바꿔서 열었어요. 붙여넣은 원본은 바뀌지 않아요.` : `'${p.name}'을(를) 불러왔어요.`)
    } catch (ex) {
      err.hidden = false
      err.textContent = ex instanceof SyntaxError ? 'JSON 형식이 아니에요.' : (ex as Error).message
    }
  })
}
