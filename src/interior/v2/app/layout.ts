// 화면 뼈대 HTML (상태 없음)
import { TEMPLATES } from '../../templates.ts'
import { CAMERA_ENABLED } from './config.ts'
import { themeSegHtml } from './theme.ts'
import { drawingsHtml } from './drawingsHtml.ts'
import { detailHtml, missionHtml, quickHtml, todHtml } from './housingUi.ts'
import { scriptHtml } from './scriptUi.ts'

export function layoutHtml(): string {
  return `
<div class="rs">
  <header class="rs-top">
    <button class="rs-btn" id="rs-home-btn" title="건물 목록으로 (건물마다 따로 저장돼요)">☰ 건물 목록</button>
    <div class="rs-brand">아르키 빌드 <span class="rs-badge" id="rs-bname-badge">하우징 시험판</span> <small id="rs-bname"></small></div>
    <div class="rs-seg" role="group" aria-label="보기">
      <button data-view="plan">평면</button><button data-view="3d">3D</button><button data-view="walk">걷기</button>
    </div>
    <div class="rs-group">
      <button class="rs-btn" id="rs-undo" title="되돌리기 (Ctrl+Z)">↶ 되돌리기</button>
      <button class="rs-btn" id="rs-redo" title="다시 하기 (Ctrl+Y)">↷</button>
    </div>
    ${quickHtml()}
    ${scriptHtml()}
    <div class="rs-spacer"></div>
    <div class="rs-group">
      <select id="rs-template" aria-label="이 층을 템플릿으로 바꾸기">
        <option value="">이 층을 템플릿으로</option>
        ${TEMPLATES.map((t) => `<option value="${t.id}">${t.name} · ${t.desc}</option>`).join('')}
      </select>
      <button class="rs-btn" id="rs-file">저장 · 불러오기</button>
      <button class="rs-btn primary" id="rs-export">내보내기</button>
    </div>
    ${themeSegHtml()}
  </header>
  <aside class="rs-left">
    ${missionHtml()}
    <section class="rs-sec"><h2>층</h2><ul class="rs-tree rs-floorlist" id="rs-floorlist"></ul></section>
    ${CAMERA_ENABLED ? '<section class="rs-sec"><h2>카메라</h2><p class="rs-note">카메라는 <b>이미지로 내보낼 시점</b>이에요. 만들면 3D·평면 화면에 카메라 모양이 보여요.</p><div class="rs-row"><button class="rs-btn primary" id="rs-cammgr">카메라 위치 확인 · 관리</button></div><label class="rs-check"><input type="checkbox" id="rs-camicons" checked> 화면에 카메라 모양 표시</label><label class="rs-check"><input type="checkbox" id="rs-previewon" checked> 미리보기 창 표시 (카메라를 고르면 뜸)</label><div class="rs-cams"><div class="rs-presets" id="rs-presets"></div><ul class="rs-tree" id="rs-camlist"></ul></div></section>' : ''}
    ${drawingsHtml()}
    <section class="rs-sec"><h2>가구 넣기</h2><div class="rs-cat" id="rs-cat"></div></section>
    <section class="rs-sec"><h2>방 구성</h2><ul class="rs-tree" id="rs-tree"></ul></section>
  </aside>
  <main class="rs-view" id="rs-view">
    <div class="rs-floors" id="rs-floors" role="group" aria-label="층"></div>
    <div class="rs-tools" id="rs-tools">
      <button data-tool="select">선택 · 이동 <kbd>V</kbd></button>
      <button data-tool="wall">벽 그리기 <kbd>L</kbd></button>
      <button data-tool="room" title="바닥을 두 번 눌러 네모 방 (벽 4개). 붙은 벽은 같이 써요">방 만들기 <kbd>M</kbd></button>
      <button data-tool="door">문 넣기 <kbd>O</kbd></button>
      <button data-tool="window">창문 넣기 <kbd>N</kbd></button>
      <hr />
      <button data-gizmo="translate">화살표: 이동 <kbd>W</kbd></button>
      <button data-gizmo="rotate">화살표: 회전 <kbd>E</kbd></button>
      <hr />
      <button data-autoplace title="켜면 가구가 벽에 붙고 서로 겹치지 않게 놓여요. 끄면 손으로 자유롭게 놓아요. 끌 때 Alt를 누르면 잠깐 반대로 바뀌어요.">자동 정렬 <kbd>A</kbd></button>
    </div>
    <div class="rs-corner" id="rs-corner"><button class="rs-btn rs-cadbtn" data-cadtoggle aria-pressed="false" title="평면을 CAD 도면처럼 (어두운 바탕·치수·축선·방 이름)">CAD 보기</button><button class="rs-btn" id="rs-fit" title="방 전체 보기 (F)">전체 보기</button></div>
    <div class="rs-drawtools" id="rs-drawtools" role="group" aria-label="도면 그리기" hidden>
      <button data-tool="dim" title="두 점을 찍고 띄울 자리를 누르면 치수선">치수 <kbd>D</kbd></button>
      <button data-tool="text" title="누른 자리에 글씨">글씨 <kbd>T</kbd></button>
      <button data-tool="line" title="점을 이어 선 긋기 (Esc로 끝)">선 <kbd>K</kbd></button>
    </div>
    ${todHtml()}${detailHtml()}
    <div class="rs-pad" id="rs-pad" hidden>
      <button class="up" data-move="f" aria-label="앞으로">▲</button>
      <button class="lt" data-move="l" aria-label="왼쪽">◀</button>
      <button class="dn" data-move="b" aria-label="뒤로">▼</button>
      <button class="rt" data-move="r" aria-label="오른쪽">▶</button>
    </div>
    <div class="rs-shutter" id="rs-shutter">
      <button class="zoom" data-zoom="-1" aria-label="넓게 (축소)" title="넓게">−</button>
      <button class="shot" id="rs-shot" aria-label="찰칵, 지금 화면 찍기" title="지금 화면 찍기 (Space)"><span></span></button>
      <button class="zoom" data-zoom="1" aria-label="가깝게 (확대)" title="가깝게">+</button>
    </div>
    <div class="rs-flash" id="rs-flash" hidden></div>
    <div class="rs-fade" id="rs-fade"></div>
    <div class="rs-shotchip" id="rs-shotchip" hidden><img alt="방금 찍은 사진" id="rs-shotimg" /><span id="rs-shotname"></span><button class="rs-btn primary" id="rs-shotsave">다시 저장</button></div>
    <div class="rs-preview" id="rs-preview" hidden><span id="rs-preview-name"></span><button class="rs-preview-x" id="rs-preview-x" title="미리보기 창 끄기 (카메라는 그대로)">✕ 끄기</button></div>
    <div class="rs-frame" id="rs-frame" hidden><span id="rs-frame-name"></span></div>
    <div class="rs-measure" id="rs-measure" hidden></div>
    <div class="rs-cross" id="rs-cross" hidden></div>
    <div class="rs-target" id="rs-target" hidden></div>
    <button class="rs-fs" id="rs-fs" hidden>전체화면 (G)</button>
    <button class="rs-btn rs-facehouse" id="rs-facehouse" hidden title="건물 쪽으로 돌아보기 (H)">🏠 건물 쪽 보기</button>
    <div class="rs-fps" id="rs-fps" hidden></div>
    <div class="rs-hint" id="rs-hint"></div>
  </main>
  <aside class="rs-right" id="rs-right"></aside>
</div>`
}
