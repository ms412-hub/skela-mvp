// 가구 우클릭 메뉴: 누른 자리에 바로 45° 돌리기·좌우 반전·주변에 맞추기·복사·잠금·삭제.
// 돌리기·반전·맞추기·잠금은 이어서 누르기 좋게 메뉴를 열어 둔 채 두고, 복사·삭제는 누르면 닫힌다.
// 바깥을 누르거나 Esc·휠·보기 바꾸기에서 닫힌다
import { flipLooksSame, type FurnitureV2 } from '../scene2.ts'
import { S } from './state.ts'
import { esc } from './dom.ts'
import { fname } from './labels.ts'
import { act } from './actions.ts'

let menu: HTMLDivElement | null = null
let at = { x: 0, y: 0 }
const KEEP_OPEN = new Set(['rot45', 'flip', 'align', 'lock'])

export const furnMenuOpen = () => !!menu
export function closeFurnMenu() {
  if (!menu) return
  menu.remove(); menu = null
  document.removeEventListener('pointerdown', onOutside, true)
  document.removeEventListener('keydown', onKey, true)
  window.removeEventListener('wheel', closeFurnMenu, true)
  window.removeEventListener('resize', closeFurnMenu)
}
function onOutside(e: PointerEvent) { if (menu && !menu.contains(e.target as Node)) closeFurnMenu() }
function onKey(e: KeyboardEvent) {
  if (!menu) return
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFurnMenu(); return }
  // 위·아래 화살표로 메뉴 안을 옮겨 다닌다
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const items = [...menu.querySelectorAll<HTMLButtonElement>('button:not([disabled])')]
    const i = items.indexOf(document.activeElement as HTMLButtonElement)
    const n = items.length
    items[(i + (e.key === 'ArrowDown' ? 1 : n - 1) + (i < 0 && e.key === 'ArrowUp' ? 1 : 0)) % n]?.focus()
    e.preventDefault(); e.stopPropagation()
  }
}

function html(f: FurnitureV2) {
  const lk = !!f.locked, dis = lk ? 'disabled title="잠겨 있어요. 잠금을 풀면 바꿀 수 있어요"' : ''
  // 왼쪽·오른쪽 모양이 같은 가구(기본 침대·탁자 등)는 반전해도 똑같아 보여서 흐리게 (이미 켜져 있으면 끌 수 있게 둔다)
  const same = !f.flip && flipLooksSame(f.type)
  const flipDis = lk ? dis : same ? 'disabled title="이 가구는 왼쪽·오른쪽 모양이 같아서 반전해도 똑같아 보여요"' : 'title="왼쪽·오른쪽을 뒤집어요 (코너 소파·코너 책상처럼 양쪽이 다른 가구)"'
  return `<div class="rs-ctx-title">${esc(fname(f))}${lk ? ' · 🔒' : ''}</div>
    <button role="menuitem" data-ctx="rot45" ${dis}><span>↻ 45° 돌리기</span></button>
    <button role="menuitem" data-ctx="flip" ${flipDis} aria-pressed="${!!f.flip}"><span>⇋ 좌우 반전</span>${f.flip ? '<kbd>켜짐</kbd>' : same ? '<small>양쪽 같은 모양</small>' : ''}</button>
    <button role="menuitem" data-ctx="align" ${dis} title="가장 가까운 가구의 방향·줄에 맞춰요 (없으면 벽 방향)"><span>⊞ 주변에 맞추기</span></button>
    <button role="menuitem" data-ctx="dup"><span>⧉ 복사</span></button>
    <button role="menuitem" data-ctx="lock"><span>${lk ? '🔓 잠금 풀기' : '🔒 잠그기'}</span></button>
    <button role="menuitem" data-ctx="del" class="danger" ${dis}><span>✕ 삭제</span><kbd>Del</kbd></button>`
}

// 화면 밖으로 나가지 않게 자리를 맞춘다
function place() {
  if (!menu) return
  const r = menu.getBoundingClientRect(), pad = 6
  const x = Math.min(at.x, innerWidth - r.width - pad), y = at.y + r.height > innerHeight - pad ? Math.max(pad, at.y - r.height) : at.y
  menu.style.left = `${Math.max(pad, x)}px`; menu.style.top = `${y}px`
}

export function openFurnMenu(id: string, x: number, y: number) {
  closeFurnMenu()
  const f = S.plan.furniture.find((q) => q.id === id) as FurnitureV2 | undefined
  if (!f) return
  at = { x, y }
  const m = document.createElement('div')
  m.className = 'rs-ctx'; m.id = 'rs-ctx'; m.dataset.id = id
  m.setAttribute('role', 'menu'); m.setAttribute('aria-label', `${fname(f)} 메뉴`)
  m.innerHTML = html(f)
  m.addEventListener('contextmenu', (e) => e.preventDefault())
  m.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-ctx]')
    if (!b || b.disabled) return
    const a = b.dataset.ctx!
    const keep = KEEP_OPEN.has(a)
    if (!keep) closeFurnMenu()
    act(a)
    if (keep && menu) {
      // 바뀐 가구 상태(잠금 표시 등)로 다시 그린다. 누르던 버튼에 초점을 둔다
      const nf = S.plan.furniture.find((q) => q.id === id) as FurnitureV2 | undefined
      if (!nf) { closeFurnMenu(); return }
      menu.innerHTML = html(nf)
      menu.querySelector<HTMLButtonElement>(`[data-ctx="${a}"]:not([disabled])`)?.focus()
    }
  })
  document.body.append(m)
  menu = m
  place()
  document.addEventListener('pointerdown', onOutside, true)
  document.addEventListener('keydown', onKey, true)
  window.addEventListener('wheel', closeFurnMenu, true)
  window.addEventListener('resize', closeFurnMenu)
  m.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus({ preventScroll: true })
}
