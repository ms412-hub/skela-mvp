// 명령어로 짓기 칸 + AI가 쓰는 문 (window.archi). 실행 한 번 = 되돌리기 한 번
import { runScript, inspectScene, SCRIPT_SPEC, type Rooms, type RunResult } from '../script.ts'
import { roomEdges, uncovered } from '../housing.ts'
import { S } from './state.ts'
import { commit, select, undo } from './store.ts'
import { keepInView, toast } from './dom.ts'
import { fit } from './view.ts'

const EXAMPLE = `# 예시: 거실 + 침실 작은 집
방 거실 500x400
방 침실 350x400 거실 오른쪽
문 거실-침실
문 거실 아래
창 거실 아래
창 침실 위 2
가구 침대 침실 위벽
가구 협탁 침대 옆
가구 소파 거실 왼쪽벽
가구 탁자 거실 가운데
가구 의자 탁자 앞`

// 층마다 방 이름 기억. 되돌리기 등으로 벽이 없어진 방은 잊는다
const roomsByFloor = new Map<string, Rooms>()
export function roomsNow(): Rooms {
  const id = S.project.currentFloorId
  let m = roomsByFloor.get(id)
  if (!m) { m = new Map(); roomsByFloor.set(id, m) }
  for (const [n, r] of [...m]) if (!roomEdges({ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y1 }).every(([a, b]) => uncovered(S.plan, a, b).length === 0)) m.delete(n)
  return m
}

// 실행: 성공한 줄이 하나라도 있으면 한 번에 반영 (되돌리기 한 번에 전부 취소)
export function runCommands(text: string): RunResult {
  const empty = S.plan.walls.length === 0
  const r = runScript(S.plan, text, roomsNow())
  if (r.results.some((x) => x.ok)) {
    select(null)
    commit(r.plan)
    if (empty && r.plan.walls.length) fit()
  }
  return r
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

export function scriptHtml(): string {
  return `<div class="rs-quickwrap">
  <button class="rs-btn" id="rs-script-btn" aria-expanded="false" aria-controls="rs-script" title="글로 집 짓기: 한 줄에 하나씩 방·문·창·가구">⌨ 명령어</button>
  <div class="rs-quick rs-script" id="rs-script" role="dialog" aria-label="명령어로 짓기" hidden>
    <div class="rs-quickhead"><b>명령어로 짓기</b><small class="rs-qtip">한 줄에 하나 · Ctrl+Enter로 실행</small><button class="rs-quickx" data-script="close" aria-label="닫기" title="닫기 (Esc)">✕</button></div>
    <textarea id="rs-script-text" spellcheck="false" rows="9" aria-label="명령어" placeholder="방 거실 500x400&#10;방 침실 350x400 거실 오른쪽&#10;문 거실-침실&#10;가구 침대 침실 위벽"></textarea>
    <div class="rs-row"><button class="rs-btn primary" data-script="run">▶ 실행</button><button class="rs-btn" data-script="example">예시 넣기</button><button class="rs-btn" data-script="inspect">지금 상태</button></div>
    <p class="rs-script-sum" id="rs-script-sum" role="status" aria-live="polite"></p>
    <ul class="rs-script-out" id="rs-script-out"></ul>
    <details class="rs-script-help"><summary>쓰는 법</summary><pre>${esc(SCRIPT_SPEC)}</pre><p class="rs-note">안 되는 줄(겹침·없는 이름)은 그 줄만 건너뛰고 이유를 알려 줘요. 한 번 실행한 것은 되돌리기 한 번에 모두 취소돼요.</p></details>
  </div>
</div>`
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null
export function toggleScript(open?: boolean) {
  const el = $('rs-script'), btn = $('rs-script-btn')
  if (!el || !btn) return
  const on = open ?? el.hidden
  el.hidden = !on
  btn.setAttribute('aria-expanded', String(on))
  if (on) { keepInView(el); document.getElementById('rs-quick')?.setAttribute('hidden', ''); document.getElementById('rs-quick-btn')?.setAttribute('aria-expanded', 'false'); $<HTMLTextAreaElement>('rs-script-text')?.focus() }
}

function show(r: RunResult) {
  const sum = $('rs-script-sum'), out = $('rs-script-out')
  if (sum) sum.textContent = r.summary + (r.results.some((x) => x.ok) ? ' · 되돌리기 한 번에 모두 취소' : '')
  if (out) out.innerHTML = r.results.map((x) => `<li class="${x.ok ? 'ok' : 'bad'}"><b>${x.ok ? '✓' : '✗'} ${x.line}줄</b> ${esc(x.msg)}${x.ok ? '' : `<br><code>${esc(x.text)}</code>`}</li>`).join('')
}

export function initScript() {
  const ta = () => $<HTMLTextAreaElement>('rs-script-text')
  const run = () => {
    const t = ta()?.value ?? ''
    if (!t.trim()) { toast('명령어를 써 주세요. "예시 넣기"를 눌러 보세요.'); return }
    const r = runCommands(t)
    show(r)
    toast(r.summary)
  }
  document.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('#rs-script-btn, [data-script]')
    if (!b) return
    if (b.id === 'rs-script-btn') return toggleScript()
    const a = b.dataset.script
    if (a === 'close') toggleScript(false)
    else if (a === 'run') run()
    else if (a === 'example') { const t = ta(); if (t) { t.value = EXAMPLE; t.focus() } }
    else if (a === 'inspect') { const out = $('rs-script-out'), sum = $('rs-script-sum'); if (sum) sum.textContent = '지금 상태'; if (out) out.innerHTML = `<li><pre>${esc(inspectScene(S.plan, roomsNow()))}</pre></li>` }
  })
  $('rs-script')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run() }
    else if (e.key === 'Escape') { e.preventDefault(); toggleScript(false); $('rs-script-btn')?.focus() }
  })
  // AI(또는 개발자 도구)가 쓰는 문: 설명서 → 실행 → 상태 보기 → 되돌리기
  ;(window as unknown as { archi: unknown }).archi = {
    spec: () => SCRIPT_SPEC,
    run: (text: string) => { const r = runCommands(String(text)); show(r); return { summary: r.summary, lines: r.results.map((x) => `${x.ok ? '✓' : '✗'} ${x.line}: ${x.msg}`) } },
    inspect: () => inspectScene(S.plan, roomsNow()),
    undo: () => { undo(); return inspectScene(S.plan, roomsNow()) },
  }
}
