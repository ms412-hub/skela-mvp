// 화면 모드: 기본(밝은) / 다크. 고른 모드는 이 브라우저에 기억한다. 고른 적이 없으면 컴퓨터 설정을 따른다.
// 바깥 페이지(체험 페이지 틀 등)가 data-theme을 바꿔도 흔들리지 않게 우리 속성(data-ab-theme)을 따로 쓴다
export type Theme = 'light' | 'dark'
const KEY = 'archi-build-theme'
const root = document.documentElement
const systemDark = () => matchMedia('(prefers-color-scheme: dark)').matches
function saved(): Theme | null {
  try { const t = localStorage.getItem(KEY); return t === 'light' || t === 'dark' ? t : null } catch { return null }
}
export function currentTheme(): Theme {
  const a = root.getAttribute('data-ab-theme')
  return a === 'light' || a === 'dark' ? a : systemDark() ? 'dark' : 'light'
}
export function syncThemeButtons() {
  const t = currentTheme()
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-theme-set]')) b.setAttribute('aria-pressed', String(b.dataset.themeSet === t))
}
export function setTheme(t: Theme) {
  root.setAttribute('data-ab-theme', t)
  try { localStorage.setItem(KEY, t) } catch { /* 저장 못 해도 이번 화면에는 적용 */ }
  syncThemeButtons()
}
// 두 칸 버튼(기본 | 다크). 메뉴줄과 건물 목록에 같이 쓴다
export const themeSegHtml = () => `<div class="rs-seg" role="group" aria-label="화면 모드"><button data-theme-set="light" title="밝은 화면">☀ 기본</button><button data-theme-set="dark" title="어두운 화면">🌙 다크</button></div>`
// 고른 모드는 화면을 그리기 전에(이 파일을 처음 읽을 때) 바로 적용한다
{ const t = saved(); if (t) root.setAttribute('data-ab-theme', t) }
export function initTheme() {
  document.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-theme-set]')
    if (b) setTheme(b.dataset.themeSet as Theme)
  })
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncThemeButtons)
  syncThemeButtons()
}
