// 건물 목록: 건물(프로젝트)을 여러 개 따로 저장하고 골라서 연다. 저장소는 주입받는다(브라우저는 localStorage, 테스트는 Map)
import * as PR from './project.ts'
import type { BuildingKind } from './projectTemplates.ts'

export type KV = { get: (k: string) => string | null; set: (k: string, v: string) => void; remove: (k: string) => void }
export type Entry = { id: string; name: string; kind: BuildingKind | 'custom'; floors: number; updatedAt: number; thumb?: string }

export const LIB_KEY = 'skela-room-v2-library'
export const CUR_KEY = 'skela-room-v2-current'
export const projKey = (id: string) => `skela-room-v2-b-${id}`

function readList(kv: KV): Entry[] {
  try {
    const raw = kv.get(LIB_KEY)
    const arr = raw ? (JSON.parse(raw) as Entry[]) : []
    return Array.isArray(arr) ? arr.filter((e) => e && typeof e.id === 'string' && typeof e.name === 'string') : []
  } catch { return [] }
}
const writeList = (kv: KV, list: Entry[]) => kv.set(LIB_KEY, JSON.stringify(list))

// 최근 수정한 것부터
export const listBuildings = (kv: KV): Entry[] => readList(kv).sort((a, b) => b.updatedAt - a.updatedAt)

export function loadBuilding(kv: KV, id: string): PR.Project | null {
  try { const raw = kv.get(projKey(id)); return raw ? PR.fromAnyFile(JSON.parse(raw)).project : null } catch { return null }
}

function nextBuildingId(list: Entry[]) {
  let n = list.length + 1
  while (list.some((e) => e.id === `b${n}`)) n++
  return `b${n}`
}

// 저장: 프로젝트를 쓰고 목록의 이름·층 수·수정 시각을 맞춘다
export function saveBuilding(kv: KV, id: string, p: PR.Project, now: number): void {
  kv.set(projKey(id), JSON.stringify(PR.toProjectFile(p)))
  const list = readList(kv)
  const i = list.findIndex((e) => e.id === id)
  const patch = { name: p.name, floors: p.floors.length, updatedAt: now }
  if (i >= 0) list[i] = { ...list[i], ...patch }
  else list.push({ id, kind: 'custom', ...patch })
  writeList(kv, list)
}

export function createBuilding(kv: KV, p: PR.Project, kind: Entry['kind'], now: number): string {
  const list = readList(kv)
  const id = nextBuildingId(list)
  writeList(kv, [...list, { id, name: p.name, kind, floors: p.floors.length, updatedAt: now }])
  kv.set(projKey(id), JSON.stringify(PR.toProjectFile(p)))
  return id
}

export function deleteBuilding(kv: KV, id: string): void {
  writeList(kv, readList(kv).filter((e) => e.id !== id))
  kv.remove(projKey(id))
  if (kv.get(CUR_KEY) === id) kv.remove(CUR_KEY)
}

// 이름 뒤에 "사본"을 붙여 새 건물로 복제
export function duplicateBuilding(kv: KV, id: string, now: number): string | null {
  const p = loadBuilding(kv, id)
  const e = readList(kv).find((x) => x.id === id)
  if (!p || !e) return null
  const copy = { ...p, name: `${p.name} 사본` }
  const nid = createBuilding(kv, copy, e.kind, now)
  if (e.thumb) setThumb(kv, nid, e.thumb)
  return nid
}

export function renameBuilding(kv: KV, id: string, name: string, now: number): boolean {
  const n = name.trim().slice(0, 40)
  const p = loadBuilding(kv, id)
  if (!n || !p) return false
  saveBuilding(kv, id, { ...p, name: n }, now)
  return true
}

export function setThumb(kv: KV, id: string, thumb: string): void {
  const list = readList(kv)
  const i = list.findIndex((e) => e.id === id)
  if (i < 0) return
  list[i] = { ...list[i], thumb }
  writeList(kv, list)
}

export const getCurrent = (kv: KV): string | null => kv.get(CUR_KEY)
export const setCurrent = (kv: KV, id: string) => kv.set(CUR_KEY, id)

// 처음 열 때: 목록이 비어 있으면 예전 한 건물 저장분(legacy)을 첫 건물로 옮기고, 그것도 없으면 예시 건물을 만든다.
// 마지막으로 열었던 건물(없으면 가장 최근 것)의 id를 돌려준다
export function ensureLibrary(kv: KV, legacy: () => PR.Project | null, sample: () => PR.Project, sampleKind: Entry['kind'], now: number): string {
  let list = readList(kv)
  if (!list.length) {
    const old = legacy()
    const id = old ? createBuilding(kv, old, 'custom', now) : createBuilding(kv, sample(), sampleKind, now)
    setCurrent(kv, id)
    list = readList(kv)
  }
  const cur = getCurrent(kv)
  if (cur && list.some((e) => e.id === cur) && loadBuilding(kv, cur)) return cur
  const first = listBuildings(kv).find((e) => loadBuilding(kv, e.id))
  if (first) { setCurrent(kv, first.id); return first.id }
  const id = createBuilding(kv, sample(), sampleKind, now)
  setCurrent(kv, id)
  return id
}

// 예전 방식(건물 하나만 저장하던 칸들)에 남아 있는 작업을 각각 따로 건물로 가져온다. 한 번 가져온 칸은 다시 가져오지 않는다.
// skip: 이미 목록에 들어와 있는 칸(처음 목록을 만들 때 옮긴 칸). 가져온 건물 id 목록을 돌려준다
export const IMPORTED_KEY = 'skela-room-v2-imported'
export function importOldSaves(kv: KV, keys: string[], now: number, skip: string[] = []): string[] {
  let done: string[] = []
  try { const raw = kv.get(IMPORTED_KEY); done = raw ? (JSON.parse(raw) as string[]) : [...skip] } catch { done = [...skip] }
  if (!Array.isArray(done)) done = [...skip]
  const made: string[] = []
  for (const k of keys) {
    if (done.includes(k)) continue
    done.push(k)
    try {
      const raw = kv.get(k)
      if (!raw) continue
      const p = PR.fromAnyFile(JSON.parse(raw)).project
      made.push(createBuilding(kv, { ...p, name: `${p.name} · 예전 작업` }, 'custom', now - made.length - 1))
    } catch { /* 읽지 못하는 칸은 건너뛴다 */ }
  }
  kv.set(IMPORTED_KEY, JSON.stringify(done))
  return made
}

// 브라우저 저장소 (막혀 있으면 이번 세션 동안만 메모리에 둔다)
export function browserKV(): KV {
  const mem = new Map<string, string>()
  return {
    get: (k) => { try { return localStorage.getItem(k) } catch { return mem.get(k) ?? null } },
    set: (k, v) => { try { localStorage.setItem(k, v) } catch { mem.set(k, v) } },
    remove: (k) => { try { localStorage.removeItem(k) } catch { mem.delete(k) } },
  }
}
