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
export function modal(html: string): { el: HTMLElement; close: () => void } {
  const m = document.createElement('div')
  m.className = 'rs-modal'
  m.innerHTML = `<div class="rs-dialog" role="dialog" aria-modal="true">${html}</div>`
  document.body.appendChild(m)
  const close = () => { m.querySelectorAll<HTMLImageElement>('img[data-blob]').forEach((i) => URL.revokeObjectURL(i.src)); m.remove() }
  m.addEventListener('click', (e) => { if (e.target === m) close() })
  m.addEventListener('keydown', (e) => { if (e.key === 'Escape') close() })
  return { el: m, close }
}
