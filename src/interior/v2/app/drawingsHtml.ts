// 왼쪽 "도면" 칸의 뼈대 HTML (상태 없음. 동작은 drawingsUi.ts)
import { check } from './dom.ts'

export function drawingsHtml(): string {
  return `<section class="rs-sec rs-draw" id="rs-draw"><h2>도면</h2>
    <div class="rs-field"><label>CAD 도면 <small>(평면 화면)</small></label>
      <div class="rs-row"><button class="rs-btn rs-cadbtn" data-cadtoggle aria-pressed="false" title="평면을 CAD 도면처럼 (어두운 바탕·치수·축선·방 이름)">CAD 보기</button><button class="rs-btn" id="rs-draw-plan" title="CAD 평면도를 SVG·PNG로 내보내요">평면도 내보내기</button></div>
      <p class="rs-note">평면 화면 오른쪽 위 <b>치수(D) · 글씨(T) · 선(K)</b>으로 바로 그려요. 벽·선·치수를 그리다 <b>숫자 + Enter</b>를 치면 그 길이로 그려져요.</p>
    </div>
    <div class="rs-field"><label>단면 자르기 <small>(3D 화면)</small></label>
      <div class="rs-seg rs-cutseg" role="group" aria-label="단면 자르기">
        <button data-cut="off">끔</button><button data-cut="h">가로</button><button data-cut="z">앞뒤</button><button data-cut="x">좌우</button>
      </div></div>
    <div class="rs-cutrow" id="rs-cutrow" hidden>
      <input type="range" id="rs-cut-t" min="0" max="100" value="50" aria-label="자르는 위치" />
      <span class="rs-cutval" id="rs-cut-v"></span>
      ${check('rs-cut-flip', '반대쪽 남기기', false)}
    </div>
    <div class="rs-row">
      <button class="rs-btn" id="rs-draw-elev" title="건물 전체를 앞·뒤·옆에서 똑바로 본 그림과 조감도를 내보내요">사방 입면도 · 조감도</button>
      <button class="rs-btn" id="rs-draw-unfold" title="방 하나를 골라 네 벽을 상자 펴듯 펼쳐 봐요">전개도 (방 펼치기)</button>
    </div>
    <div class="rs-field"><label>밑그림 사진 <small>(평면 화면에서 따라 그리기)</small></label>
      <div class="rs-row"><button class="rs-btn" id="rs-ul-add">사진 올리기</button><input type="file" id="rs-ul-file" accept="image/*" hidden /></div>
    </div>
    <div class="rs-ul" id="rs-ul" hidden>
      ${check('rs-ul-show', '밑그림 보이기', true)}
      <div class="rs-fields">
        <div class="rs-field"><label for="rs-ul-w">가로 길이(cm)</label><input type="number" id="rs-ul-w" min="50" step="10" /></div>
        <div class="rs-field"><label for="rs-ul-op">진하기</label><input type="range" id="rs-ul-op" min="10" max="90" /></div>
        <div class="rs-field"><label for="rs-ul-x">가운데 X(cm)</label><input type="number" id="rs-ul-x" step="10" /></div>
        <div class="rs-field"><label for="rs-ul-y">가운데 Y(cm)</label><input type="number" id="rs-ul-y" step="10" /></div>
      </div>
      <div class="rs-fields">
        <div class="rs-field"><label for="rs-ul-real">아는 길이(cm)</label><input type="number" id="rs-ul-real" min="10" value="300" /></div>
        <div class="rs-field"><label>&nbsp;</label><button class="rs-btn" id="rs-ul-cal" title="사진 위에서 길이를 아는 두 점을 찍으면 크기를 맞춰요">두 점 찍어 크기 맞추기</button></div>
      </div>
      <div class="rs-row"><button class="rs-btn danger" id="rs-ul-del">밑그림 지우기</button></div>
    </div>
  </section>`
}
