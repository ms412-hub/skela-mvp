// DOM 도우미: 요소 찾기, 글자 이스케이프, 입력칸 HTML, 알림, 모달
export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
export const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888888'
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
export const num = (id: string, label: string, v: number, attrs = '') => `<div class="rs-field"><label for="${id}">${label}</label><input type="number" id="${id}" value="${Math.round(v)}" ${attrs} /></div>`
export const opt = (v: string, label: string, cur: string) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${label}</option>`
export const check = (id: string, label: string, on: boolean, dis = false) => `<label class="rs-check"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} ${dis ? 'disabled' : ''}/> ${label}</label>`

let toastTimer = 0
export function toast(msg: string) {
  const viewEl = $('rs-view')
  viewEl.querySelector('.rs-toast')?.remove()
  const t = document.createElement('div')
  t.className = 'rs-toast'; t.textContent = msg
  viewEl.appendChild(t)
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => t.remove(), 2800)
}

/* ───── 모달 공통 ───── */
// onClose: 창이 어떻게 닫히든(Esc·바깥 누르기·닫기 버튼) 한 번 하는 정리 (3D 그림 끄기 등)
export function modal(html: string): { el: HTMLElement; close: () => void; onClose: (fn: () => void) => void } {
  const m = document.createElement('div')
  m.className = 'rs-modal'
  m.innerHTML = `<div class="rs-dialog" role="dialog" aria-modal="true">${html}</div>`
  document.body.appendChild(m)
  // Esc: 커서가 창 밖(창을 연 버튼 등)에 있어도 닫힌다. 창이 여러 개면 맨 위 창만
  const onKey = (e: KeyboardEvent) => {
    if (!m.isConnected) { document.removeEventListener('keydown', onKey, true); return }
    if (e.key !== 'Escape') return
    const all = document.querySelectorAll('.rs-modal')
    if (all[all.length - 1] !== m) return
    e.preventDefault(); e.stopPropagation(); close()
  }
  const cleanups: (() => void)[] = []
  let closed = false
  const close = () => { if (closed) return; closed = true; for (const fn of cleanups) { try { fn() } catch { /* 정리 하나가 실패해도 창은 닫는다 */ } } m.querySelectorAll<HTMLImageElement>('img[data-blob]').forEach((i) => URL.revokeObjectURL(i.src)); m.remove(); document.removeEventListener('keydown', onKey, true) }
  m.addEventListener('click', (e) => { if (e.target === m) close() })
  document.addEventListener('keydown', onKey, true)
  // 열면 커서를 창 안으로 (키보드로 바로 쓰고, 화면 읽기 프로그램도 창을 읽게)
  const dlg = m.querySelector<HTMLElement>('.rs-dialog')
  if (dlg) { dlg.tabIndex = -1; dlg.focus({ preventScroll: true }) }
  return { el: m, close, onClose: (fn) => { cleanups.push(fn) } }
}
