// 왼쪽·오른쪽 패널 그리기
import type { Anno, Opening, Wall } from '../../Plan.ts'
import * as P from '../../Plan.ts'
import { CATALOG_V2, CATEGORY_NAME, furnitureTypeV2, matchType, type Category } from '../catalog2.ts'
import { isVisible, type FurnitureV2 } from '../scene2.ts'
import { ASPECTS, PRESETS, PRESET_ORDER, type OutFormat, type SizeName, type VCamera } from '../camera.ts'
import * as PR from '../project.ts'
import { S } from './state.ts'
import { CAMERA_ENABLED, SHUTTER_ENABLED } from './config.ts'
import { $, esc, num, opt, check } from './dom.ts'
import { FORMAT_NAME, fname } from './labels.ts'
import { findSel, floorName, hist } from './store.ts'
import { root, viewEl } from './elements.ts'
import { editable, renderHint } from './input.ts'
import { ROOF_KINDS } from '../roof.ts'
import { FLOOR_TEX, WALL_TEX, FLOOR_SUGGEST, WALL_SUGGEST, floorTexOf, wallTexOf, exteriorTexOf, type SurfaceTex } from '../surfaces.ts'
import { swatchUrl } from './surfaceTex.ts'
import { modelsOn } from './models.ts'
import { colorForTex, colorForWallTex, roomFloorOf, roomWallOf } from '../roomFloors.ts'
import { syncDrawingsUi } from './drawingsUi.ts'
import { annoLabel, syncCad } from './cadView.ts'
import { syncHousing } from './housingUi.ts'

/* ───── 패널 ───── */
export const wallNo = (id: string) => S.plan.walls.findIndex((w) => w.id === id) + 1

const CLOSED_CATS_KEY = 'skela-room-v2-closed-cats'
function loadClosedCats(): string[] { try { const v = JSON.parse(localStorage.getItem(CLOSED_CATS_KEY) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
function saveClosedCats(v: string[]) { try { localStorage.setItem(CLOSED_CATS_KEY, JSON.stringify(v)) } catch { /* 기억 못 해도 된다 */ } }

export function renderFloors() {
  const tabs = S.project.floors.map((f) => `<button data-floor="${f.id}" aria-pressed="${!S.stack && f.id === S.project.currentFloorId}">${esc(f.name)}</button>`).join('')
  $('rs-floors').innerHTML = tabs + `<span class="sep"></span><button data-act="addfloor" title="층 추가">+</button><button data-act="stack" aria-pressed="${S.stack}" title="모든 층 쌓아 보기">쌓아 보기</button>`
  const n = S.project.floors.length
  $('rs-floorlist').innerHTML = [...S.project.floors].reverse().map((f) => {
    const i = S.project.floors.indexOf(f)
    return `<li><button data-floor="${f.id}" aria-current="${f.id === S.project.currentFloorId}" title="바닥 높이 ${PR.floorElevation(S.project, f.id)}cm">${esc(f.name)}<span>가구 ${f.plan.furniture.length}</span></button>` +
      `<button class="mini" data-floorup="${f.id}" ${i === n - 1 ? 'disabled' : ''} title="위로">↑</button><button class="mini" data-floordown="${f.id}" ${i === 0 ? 'disabled' : ''} title="아래로">↓</button>` +
      `<button class="mini" data-floordup="${f.id}" title="복제">⧉</button><button class="mini" data-floordel="${f.id}" ${n <= 1 ? 'disabled' : ''} title="삭제">✕</button></li>`
  }).join('')
}
export function renderCams() {
  if (!CAMERA_ENABLED) return
  const cur = (id: string) => String(S.sel?.kind === 'camera' && S.sel.id === id)
  $('rs-camlist').innerHTML = S.project.cameras.length
    ? S.project.cameras.map((c) => `<li><button data-pick="camera:${c.id}" aria-current="${cur(c.id)}">${esc(c.name)}<span class="tag">${floorName(c.floorId)} · ${PRESETS[c.preset].label}</span></button></li>`).join('')
    : '<li class="rs-note">위 버튼으로 촬영용 카메라를 만들어요.</li>'
}
export function renderTree() {
  const cur = (k: string, id: string) => (S.sel?.kind === k && S.sel.id === id ? 'true' : 'false')
  const furn = (S.plan.furniture as FurnitureV2[]).map((f) => `<li><button data-pick="furniture:${f.id}" aria-current="${cur('furniture', f.id)}" class="${isVisible(f) ? '' : 'dim'}">${esc(fname(f))}${f.locked ? ' 🔒' : ''}<span>${isVisible(f) ? `${f.w}×${f.d}` : '숨김'}</span></button></li>`).join('')
  const walls = S.plan.walls.map((w, i) => `<li><button data-pick="wall:${w.id}" aria-current="${cur('wall', w.id)}">벽 ${i + 1}<span>${Math.round(P.wallLength(w))} cm</span></button></li>`).join('')
  const ops = S.plan.openings.map((o) => `<li><button data-pick="opening:${o.id}" aria-current="${cur('opening', o.id)}">${o.kind === 'door' ? '문' : '창문'} · 벽 ${wallNo(o.wallId)}<span>${o.width} cm</span></button></li>`).join('')
  $('rs-tree').innerHTML = `<li class="grp">가구 ${S.plan.furniture.length}</li>${furn || '<li class="rs-note">가구 넣기에서 골라 넣어요.</li>'}<li class="grp">벽 ${S.plan.walls.length}</li>${walls}<li class="grp">문 · 창문 ${S.plan.openings.length}</li>${ops}`
}


// 재질 고르기: 무늬 그림 버튼 묶음. 누르면 onField(field, 값)과 같다 (actions.ts의 data-sw)
function swatches(field: string, label: string, items: { id: string; label: string; tex: SurfaceTex; color: string }[], cur: string, wall: boolean): string {
  return `<div class="rs-field wide"><span class="rs-sw-lb" id="${field}-lb">${label}</span><div class="rs-swatches" role="radiogroup" aria-labelledby="${field}-lb">${items.map((t) => {
    const url = swatchUrl(t.tex, wall, t.color)
    const on = t.id === cur
    return `<button type="button" class="rs-sw" role="radio" aria-checked="${on}" data-sw="${field}" data-val="${t.id}" title="${esc(t.label)}"><span class="rs-sw-img" style="background-color:${t.color};${url ? `background-image:url(${url})` : ''}"></span><span class="rs-sw-name">${esc(t.label)}</span></button>`
  }).join('')}</div></div>`
}

export function renderInspector() {
  const el = $('rs-right')
  const cur = S.sel && findSel(S.sel)
  if (S.sel?.kind === 'camera' && cur) {
    const c = cur as VCamera
    el.innerHTML = `<section class="rs-sec">
      <h2>카메라</h2><p class="rs-title">${esc(c.name)}</p><p class="rs-sub">${PRESETS[c.preset].label} · ${floorName(c.floorId)} · 단위 cm</p>
      <div class="rs-fields">
        <div class="rs-field wide"><label for="c-name">이름</label><input type="text" id="c-name" value="${esc(c.name)}" /></div>
        <div class="rs-field"><label for="c-proj">투영</label><select id="c-proj">${opt('perspective', '원근', c.projection)}${opt('orthographic', '직교', c.projection)}</select></div>
        ${c.projection === 'perspective' ? num('c-fov', '화각 (°)', c.fovDeg, 'min="20" max="100" step="5"') : num('c-span', '보이는 세로 (cm)', c.orthoSpan, 'min="50" step="50"')}
        <div class="rs-field"><label for="c-aspect">비율</label><select id="c-aspect">${ASPECTS.map((a) => opt(a, a, c.aspect)).join('')}</select></div>
        <div class="rs-field"><label for="c-cut">앞쪽 벽</label><select id="c-cut">${opt('auto', '자동 숨김', c.cutaway)}${opt('none', '그대로', c.cutaway)}</select></div>
        ${num('c-x', '카메라 X', c.pos.x, 'step="10"')}${num('c-y', '카메라 Y', c.pos.y, 'step="10"')}
        ${num('c-h', '카메라 높이', c.pos.h, 'step="10"')}${num('c-th', '보는 점 높이', c.target.h, 'step="10"')}
        ${num('c-tx', '보는 점 X', c.target.x, 'step="10"')}${num('c-ty', '보는 점 Y', c.target.y, 'step="10"')}
      </div>
      <p class="rs-note">3D·평면 화면에서 <b>카메라 몸통</b>을 끌면 자리가, <b>동그란 점</b>(카메라 앞)을 끌면 보는 곳이 바뀌어요.</p>
      <div class="rs-row">
        <button class="rs-btn primary" data-act="camlook">카메라로 보기</button><button class="rs-btn" data-act="campreview">${S.previewOn ? '미리보기 끄기' : '미리보기 켜기'}</button>
        <button class="rs-btn" data-act="camgrab" ${S.view === 'cam' ? 'disabled title="3D·평면·걷기 보기에서 쓸 수 있어요"' : ''}>현재 시점으로 덮어쓰기</button>
        <button class="rs-btn" data-act="camfit">방에 다시 맞추기</button>
      </div>
    </section>
    <section class="rs-sec">
      <h2>이 카메라로 내보내기</h2>
      <div class="rs-fields">
        <div class="rs-field"><label for="c-fmt">형식</label><select id="c-fmt">${(Object.keys(FORMAT_NAME) as OutFormat[]).map((f) => opt(f, FORMAT_NAME[f], c.output.format)).join('')}</select></div>
        <div class="rs-field"><label for="c-size">크기</label><select id="c-size">${(['HD', 'FHD', 'QHD', '4K'] as SizeName[]).map((s) => opt(s, s, c.output.size)).join('')}</select></div>
        <div class="rs-field wide">${check('c-trans', '투명 배경', c.output.transparent, c.output.format === 'jpg')}</div>
      </div>
      <div class="rs-row"><button class="rs-btn primary" data-act="camexport">이미지 만들기</button><button class="rs-btn danger" data-act="del">카메라 삭제</button></div>
    </section>`
  } else if (S.sel?.kind === 'furniture' && cur) {
    const f = cur as FurnitureV2
    const t = furnitureTypeV2(f.type)
    el.innerHTML = `<section class="rs-sec">
      <h2>속성</h2><p class="rs-title">${esc(fname(f))}</p><p class="rs-sub">${t ? CATEGORY_NAME[t.category] : ''} · 기본 무료 팩 · 단위 cm</p>
      <div class="rs-fields">
        ${num('f-w', '가로', f.w, 'min="5" step="5"')}${num('f-d', '깊이', f.d, 'min="5" step="5"')}
        ${num('f-h', '높이', f.h, 'min="1" step="5"')}${num('f-rot', '회전 (°)', f.rot, 'step="15"')}
        ${num('f-x', '위치 X', f.x, 'step="5"')}${num('f-y', '위치 Y', f.y, 'step="5"')}
        <div class="rs-field wide"><label for="f-color">색</label><input type="color" id="f-color" value="${f.color}" /></div>
      </div>
      <div>${check('f-visible', '보이기', isVisible(f))}${check('f-locked', '잠금 (옮기기·삭제 막기)', !!f.locked)}${check('f-exportable', '내보내기에 포함', f.exportable !== false)}</div>
      <div class="rs-row">
        <button class="rs-btn" data-act="rot90" ${f.locked ? 'disabled' : ''}>90° 돌리기</button>
        <button class="rs-btn" data-act="dup">복제</button>
        <button class="rs-btn" data-act="sprite">스프라이트</button>
        <button class="rs-btn danger" data-act="del" ${f.locked ? 'disabled' : ''}>삭제</button>
      </div></section>`
  } else if (S.sel?.kind === 'wall' && cur) {
    const w = cur as Wall
    el.innerHTML = `<section class="rs-sec">
      <h2>속성</h2><p class="rs-title">벽 ${wallNo(w.id)}</p><p class="rs-sub">${floorName(S.project.currentFloorId)} · 단위 cm</p>
      <div class="rs-fields">${num('w-len', '길이', P.wallLength(w), 'min="20" step="10"')}${num('w-h', '높이', w.height, 'min="50" step="10"')}${num('w-t', '두께', w.thickness, 'min="2" step="1"')}</div>
      <div class="rs-row"><button class="rs-btn" data-act="adddoor">문 넣기</button><button class="rs-btn" data-act="addwin">창문 넣기</button><button class="rs-btn danger" data-act="del">삭제</button></div></section>`
  } else if (S.sel?.kind === 'anno' && cur) {
    const a = cur as Anno
    const fields = a.kind === 'text'
      ? `<div class="rs-field wide"><label for="an-text">글씨</label><input type="text" id="an-text" maxlength="60" value="${esc(a.text)}" /></div>${num('an-size', '글자 높이 (cm)', a.size, 'min="5" step="5"')}`
      : a.kind === 'dim' ? num('an-off', '띄운 거리 (cm)', a.off, 'step="10"') : ''
    el.innerHTML = `<section class="rs-sec">
      <h2>속성</h2><p class="rs-title">${esc(annoLabel(a))}</p><p class="rs-sub">도면 표시 · 평면과 CAD 도면에만 보여요</p>
      <div class="rs-fields">${fields}</div>
      <div class="rs-row"><button class="rs-btn danger" data-act="del">삭제</button></div></section>`
  } else if (S.sel?.kind === 'room' && cur) {
    const r = cur as { idx: number; name: string; area: number }
    const rf = roomFloorOf(S.plan, r.idx)
    const rw = roomWallOf(S.plan, r.idx)
    el.innerHTML = `<section class="rs-sec">
      <h2>방 바닥</h2><p class="rs-title">${esc(r.name)}</p><p class="rs-sub">${floorName(S.project.currentFloorId)} · 약 ${r.area.toFixed(1)} m²</p>
      <div class="rs-fields">
        ${swatches('r-tex', '바닥 재질', [{ id: 'same', label: '층 바닥과 같게', tex: floorTexOf(S.plan), color: S.plan.floorColor }, ...FLOOR_TEX.map((t) => ({ ...t, tex: t.id, color: colorForTex(S.plan, rf, t.id) }))], rf.own ? rf.tex : 'same', false)}
        <div class="rs-field"><label for="r-color">바닥색</label><input type="color" id="r-color" value="${rf.color}" /></div>
      </div>
      <p class="rs-note">${rf.own ? '이 방만 따로 바닥을 정했어요.' : `지금은 층 바닥(${FLOOR_TEX.find((t) => t.id === rf.tex)?.label ?? ''})과 같아요. 바꾸면 <b>이 방만</b> 달라져요.`}${modelsOn(S.detail) ? '' : ' 무늬는 가구 모양 <b>보통</b>에서 보여요.'}</p>
      ${rf.own ? '<div class="rs-row"><button class="rs-btn" data-act="roomreset">층 바닥과 같게 되돌리기</button></div>' : ''}
    </section>
    <section class="rs-sec">
      <h2>방 벽</h2>
      <div class="rs-fields">
        ${swatches('rw-tex', '벽 재질 (이 방 쪽 면)', [{ id: 'same', label: '층 벽과 같게', tex: wallTexOf(S.plan), color: S.plan.wallColor }, ...WALL_TEX.map((t) => ({ ...t, tex: t.id, color: colorForWallTex(S.plan, rw, t.id) }))], rw.own ? rw.tex : 'same', true)}
        <div class="rs-field"><label for="rw-color">벽색</label><input type="color" id="rw-color" value="${rw.color}" /></div>
      </div>
      <p class="rs-note">${rw.own ? '이 방 벽만 따로 정했어요. 옆 방 쪽 면은 그대로예요.' : '바꾸면 이 방을 둘러싼 벽의 <b>안쪽 면만</b> 달라져요. 옆 방·바깥 쪽 면은 그대로예요.'}</p>
      ${rw.own ? '<div class="rs-row"><button class="rs-btn" data-act="roomwallreset">층 벽과 같게 되돌리기</button></div>' : ''}
    </section>`
  } else if (S.sel?.kind === 'opening' && cur) {
    const o = cur as Opening
    el.innerHTML = `<section class="rs-sec">
      <h2>속성</h2><p class="rs-title">${o.kind === 'door' ? '문' : '창문'}</p><p class="rs-sub">벽 ${wallNo(o.wallId)} · 단위 cm</p>
      <div class="rs-fields">${num('o-w', '폭', o.width, 'min="30" step="10"')}${num('o-h', '높이', o.height, 'min="30" step="5"')}${o.kind === 'window' ? num('o-sill', '바닥에서', o.sill, 'min="0" step="5"') : ''}
        <div class="rs-field wide"><label for="o-t">벽 위 위치</label><input type="range" id="o-t" min="0" max="1" step="0.01" value="${o.t}" /></div></div>
      <div class="rs-row"><button class="rs-btn danger" data-act="del">삭제</button></div></section>`
  } else {
    const b = P.planBounds(S.plan)
    const m2 = ((b.x1 - b.x0) * (b.y1 - b.y0)) / 10000
    const fl = PR.currentFloor(S.project)
    el.innerHTML = `<section class="rs-sec">
      <h2>프로젝트</h2>
      <div class="rs-fields">
        <div class="rs-field wide"><label for="pj-name">프로젝트 이름</label><input type="text" id="pj-name" value="${esc(S.project.name)}" /></div>
        <div class="rs-field"><label for="fl-name">이 층 이름</label><input type="text" id="fl-name" value="${esc(fl.name)}" /></div>
        ${num('pj-gap', '층 간격 (cm)', S.project.floorGap, 'min="200" step="10"')}
        ${swatches('p-floortex', '바닥 재질 (이 층)', FLOOR_TEX.map((t) => ({ ...t, tex: t.id, color: t.id === floorTexOf(S.plan) ? S.plan.floorColor : FLOOR_SUGGEST[t.id] })), floorTexOf(S.plan), false)}
        <div class="rs-field"><label for="p-floor">바닥색</label><input type="color" id="p-floor" value="${S.plan.floorColor}" /></div>
        ${swatches('p-walltex', '벽 재질 (이 층 실내)', WALL_TEX.map((t) => ({ ...t, tex: t.id, color: t.id === wallTexOf(S.plan) ? S.plan.wallColor : WALL_SUGGEST[t.id] })), wallTexOf(S.plan), true)}
        <div class="rs-field"><label for="p-wall">벽색 (이 층 실내)</label><input type="color" id="p-wall" value="${S.plan.wallColor}" /></div>
        ${swatches('pj-exttex', '바깥벽 재질 (집 전체)', WALL_TEX.map((t) => ({ ...t, tex: t.id, color: t.id === exteriorTexOf(S.project) ? PR.exteriorColor(S.project) : WALL_SUGGEST[t.id] })), exteriorTexOf(S.project), true)}
        <div class="rs-field"><label for="pj-ext">바깥벽색 (집 전체)</label><input type="color" id="pj-ext" value="${PR.exteriorColor(S.project)}" /></div>
        <div class="rs-field"><label for="pj-roof">지붕</label><select id="pj-roof">${ROOF_KINDS.map((r) => opt(r.id, r.label, S.project.roof?.kind ?? 'none')).join('')}</select></div>
        <div class="rs-field"><label for="pj-roofc">지붕색</label><input type="color" id="pj-roofc" value="${S.project.roof?.color ?? '#6b4a3a'}" ${(S.project.roof?.kind ?? 'none') === 'none' ? 'disabled' : ''} /></div>
      </div>
      <p class="rs-note">방마다 바닥을 다르게 하려면 3D·평면에서 그 방 <b>바닥을 눌러</b> 고르세요.</p>
      <p class="rs-note">지붕은 <b>쌓아 보기</b>와 걷기에서 집 밖으로 나갔을 때 보여요.</p>
      ${modelsOn(S.detail) ? '' : '<p class="rs-note" id="rs-texnote">재질 무늬는 가구 모양 <b>보통</b>에서 보여요. 지금은 <b>간단</b>이라 색만 칠해져요.</p>'}
      <div class="rs-stat"><span>이 층 바깥 크기</span><b>${((b.x1 - b.x0) / 100).toFixed(1)} × ${((b.y1 - b.y0) / 100).toFixed(1)} m</b></div>
      <div class="rs-stat"><span>이 층 넓이 (대략)</span><b>${m2.toFixed(1)} m² · ${(m2 / 3.3058).toFixed(1)}평</b></div>
      <div class="rs-stat"><span>${CAMERA_ENABLED ? '층 · 카메라' : '층'}</span><b>${S.project.floors.length}개${CAMERA_ENABLED ? ` · ${S.project.cameras.length}개` : ''}</b></div>
    </section>
    <section class="rs-sec">
      <h2>v2 시제품에서 해볼 것</h2>
      <p class="rs-note">1. 화면 위 <b>1F · 2F</b> 탭으로 층을 바꾸고, <b>쌓아 보기</b>로 전체를 봐요.<br />${CAMERA_ENABLED ? '2. 왼쪽 <b>카메라</b>를 고르면 오른쪽 아래에 미리보기가 떠요. <b>카메라로 보기</b>로 찍힐 화면을 확인해요.<br />3' : '2'}. 위 <b>내보내기</b>에서 이미지(지금 3D 화면)·스프라이트·GLB/OBJ를 만들어요.</p>
      <p class="rs-note">내보낸 파일은 저장 버튼으로 받아요(확인 창이 떠요). 3D 파일과 스프라이트 묶음은 ZIP으로 저장돼요.</p>
    </section>`
  }
}

export function renderPanels() {
  $('rs-bname').textContent = S.project.name // 지금 연 건물 이름
  renderFloors()
  renderCams()
  renderTree()
  renderInspector()
  ;($('rs-undo') as HTMLButtonElement).disabled = !hist.canUndo()
  ;($('rs-redo') as HTMLButtonElement).disabled = !hist.canRedo()
  root.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === S.view)))
  viewEl.querySelector<HTMLButtonElement>('[data-autoplace]')?.setAttribute('aria-pressed', String(S.autoPlace))
  viewEl.querySelectorAll<HTMLButtonElement>('[data-gizmo]').forEach((b) => b.setAttribute('aria-pressed', String(S.gizmoOn && b.dataset.gizmo === S.gizmoMode)))
  ;($('rs-tools') as HTMLElement).hidden = !editable() || S.view === 'walk'
  $('rs-floors').hidden = S.view === 'cam' // 카메라로 보는 동안은 층 탭을 숨겨 버튼과 겹치지 않게
  const sh = $('rs-shutter')
  sh.dataset.mode = S.view
  sh.hidden = S.stack || !CAMERA_ENABLED || !SHUTTER_ENABLED
  renderHint()
  syncDrawingsUi()
  syncCad()
  syncHousing()
}

// 이벤트 연결 같은 시작 작업: main.ts가 원래 순서대로 부른다
export function initPanels() {
  
  {
    const cats: Category[] = ['furniture', 'appliance', 'lighting', 'decor', 'architecture']
    // 분류마다 접고 펼 수 있다. 접은 상태는 이 브라우저에 기억한다. 위의 찾기 칸으로 이름을 걸러 볼 수 있다
    const closed = loadClosedCats()
    $('rs-cat').innerHTML = `<input type="search" id="rs-catq" class="rs-catq" placeholder="가구 찾기 (예: 침대, sofa)" aria-label="가구 찾기" />` +
      `<button type="button" class="rs-btn rs-catbrowse" data-quickopen="1" title="그림으로 보며 고르기 (Q)">🖼 그림으로 모아보기 · ${CATALOG_V2.length}개</button>` +
      `<div class="rs-catall"><button type="button" data-catall="open">모두 펴기</button><button type="button" data-catall="close">모두 접기</button></div>` +
      cats.map((c) => {
        const items = CATALOG_V2.filter((t) => t.category === c)
        return `<details class="rs-catgrp" data-cat="${c}" ${closed.includes(c) ? '' : 'open'}><summary>${CATEGORY_NAME[c]} <span class="n">${items.length}</span></summary><div class="rs-catgrid">` +
          items.map((t) => `<button data-add="${t.id}" data-name="${t.name}" title="${t.name} 넣기${t.pack === 'kenney' ? ' · Kenney (CC0)' : ''}"><b>${t.name}</b><span>${t.w}×${t.d}${t.pack === 'kenney' ? ' <em class="rs-kbadge">K</em>' : ''}</span></button>`).join('') + '</div></details>'
      }).join('')
    const catEl = $('rs-cat')
    catEl.addEventListener('toggle', () => saveClosedCats([...catEl.querySelectorAll<HTMLDetailsElement>('details[data-cat]')].filter((d) => !d.open).map((d) => d.dataset.cat as string)), true)
    catEl.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-catall]')
      if (!b) return
      catEl.querySelectorAll<HTMLDetailsElement>('details[data-cat]').forEach((d) => { d.open = b.dataset.catall === 'open' })
    })
    ;($('rs-catq') as HTMLInputElement).addEventListener('input', (e) => {
      const q = (e.target as HTMLInputElement).value.trim()
      catEl.querySelectorAll<HTMLDetailsElement>('details[data-cat]').forEach((d) => {
        let any = false
        d.querySelectorAll<HTMLElement>('[data-add]').forEach((b) => { const t = furnitureTypeV2(b.dataset.add ?? ''); const hit = !q || (!!t && matchType(t, q)); b.hidden = !hit; any ||= hit })
        d.hidden = !any
        if (q && any) d.open = true // 찾는 동안은 맞는 분류를 펼친다
      })
    })
    if (CAMERA_ENABLED) $('rs-presets').innerHTML = PRESET_ORDER.map((p) => `<button data-newcam="${p}">+ ${PRESETS[p].label}</button>`).join('') + `<button data-newcam="current">+ 현재 시점</button>`
  }
}

