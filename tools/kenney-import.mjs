// Kenney Furniture Kit(CC0) OBJ → 아르키 빌드 가구 데이터(src/interior/v2/kenney/kenneyData.ts)
// 쓰는 법: node tools/kenney-import.mjs <Models 폴더>
//  - 모델은 색만 쓰는 로우폴리라 그림 파일이 없다. 모양(점·면)과 재질 색만 꺼낸다.
//  - 단위: Kenney 1칸 = 18cm 로 맞춘다 (더블 침대 172×202cm, 냉장고 높이 166cm 정도가 된다).
//  - 방향: Kenney 모델은 앞이 -z, 아르키 빌드는 앞이 +z 라서 y축으로 180도 돌린다.
//  - 가운데 정렬: 바닥 가운데가 원점. 벽·천장·탁자 위에 두는 것은 lift(cm)만큼 띄운다.
//  - 박스: 모델의 떨어진 조각마다 감싸는 상자를 만들어 충돌·도면·내보내기에 쓴다 (큰 것부터 최대 40개).
import fs from 'node:fs'
import path from 'node:path'

const DIR = process.argv[2]
if (!DIR) { console.error('Models 폴더를 주세요'); process.exit(1) }
const OUT = new URL('../src/interior/v2/kenney/kenneyData.ts', import.meta.url)
const UNIT = 18

// 가져올 모델: [Kenney 이름, 한글 이름, 분류, 공간들, 역할, 띄우기(cm), 높이 배율, 앉는 높이(cm), 찾기 말]
// 역할: wall 벽에 붙음, seat 탁자 밑에 넣는 의자, table 의자를 밑에 넣는 탁자, floor 바닥 깔개, '' 없음
// 벽·바닥 조각(wall*, floor*, doorway*, paneling)은 아르키 빌드의 벽·문으로 만들므로 뺀다.
const ITEMS = [
  // 침실
  ['bedDouble', '더블 침대', 'furniture', ['bedroom'], 'wall', 0, 1, 50, '침대 bed 퀸'],
  ['bedSingle', '싱글 침대', 'furniture', ['bedroom'], 'wall', 0, 1, 50, '침대 bed 1인'],
  ['bedBunk', '이층 침대', 'furniture', ['bedroom'], 'wall', 0, 1, 0, '침대 bed 벙커 아이방'],
  ['cabinetBed', '협탁', 'furniture', ['bedroom'], 'wall', 0, 1, 0, '침대 옆 탁자 nightstand'],
  ['cabinetBedDrawer', '서랍 협탁', 'furniture', ['bedroom'], 'wall', 0, 1, 0, '침대 옆 서랍 nightstand'],
  ['cabinetBedDrawerTable', '다리 달린 서랍 협탁', 'furniture', ['bedroom'], 'wall', 0, 1, 0, '침대 옆 서랍 nightstand'],
  ['bear', '곰 인형', 'decor', ['bedroom'], '', 0, 1, 0, '인형 장난감 아이방 teddy'],
  ['lampRoundTable', '둥근 스탠드 (협탁 위)', 'lighting', ['bedroom', 'living'], '', 47, 1, 0, '조명 무드등 lamp'],
  ['lampSquareTable', '네모 스탠드 (협탁 위)', 'lighting', ['bedroom', 'living'], '', 47, 1, 0, '조명 무드등 lamp'],
  // 거실
  ['loungeSofa', '라운지 소파', 'furniture', ['living'], 'wall', 0, 1, 42, '소파 sofa 3인'],
  ['loungeSofaLong', '카우치 소파', 'furniture', ['living'], 'wall', 0, 1, 42, '소파 sofa 긴 L'],
  ['loungeSofaCorner', '코너 소파', 'furniture', ['living'], 'wall', 0, 1, 42, '소파 sofa ㄱ자 L자'],
  ['loungeSofaOttoman', '소파 발받침', 'furniture', ['living'], '', 0, 1, 40, '오토만 스툴 ottoman'],
  ['loungeChair', '1인 소파', 'furniture', ['living'], '', 0, 1, 42, '암체어 소파 armchair'],
  ['loungeChairRelax', '흔들 안락의자', 'furniture', ['living'], '', 0, 1, 42, '안락의자 리클라이너 relax'],
  ['tableCoffee', '거실 탁자', 'furniture', ['living'], '', 0, 1, 0, '좌탁 커피 테이블 coffee'],
  ['tableCoffeeSquare', '네모 거실 탁자', 'furniture', ['living'], '', 0, 1, 0, '좌탁 커피 테이블 coffee'],
  ['tableCoffeeGlass', '유리 거실 탁자', 'furniture', ['living'], '', 0, 1, 0, '좌탁 커피 테이블 유리 glass'],
  ['tableCoffeeGlassSquare', '네모 유리 거실 탁자', 'furniture', ['living'], '', 0, 1, 0, '좌탁 커피 테이블 유리 glass'],
  ['cabinetTelevision', '낮은 TV 장', 'furniture', ['living'], 'wall', 0, 1, 0, '거실장 tv 수납'],
  ['cabinetTelevisionDoors', '문 달린 TV 장', 'furniture', ['living'], 'wall', 0, 1, 0, '거실장 tv 수납'],
  ['televisionModern', '벽걸이 TV (장 위)', 'appliance', ['living'], 'wall', 56, 1, 0, '텔레비전 tv 티비'],
  ['televisionVintage', '옛날 TV (장 위)', 'appliance', ['living'], '', 56, 1, 0, '텔레비전 tv 브라운관 레트로'],
  ['radio', '라디오 (탁자 위)', 'appliance', ['living'], '', 69, 1, 0, '음악 레트로 radio'],
  ['speaker', '큰 스피커', 'appliance', ['living'], '', 0, 1, 0, '음향 오디오 speaker'],
  ['speakerSmall', '작은 스피커', 'appliance', ['living'], '', 0, 1, 0, '음향 오디오 speaker'],
  ['sideTable', '사이드 테이블', 'furniture', ['living', 'bedroom'], 'wall', 0, 1, 0, '콘솔 수납 side'],
  ['sideTableDrawers', '서랍 사이드 테이블', 'furniture', ['living', 'bedroom'], 'wall', 0, 1, 0, '콘솔 서랍 수납 side'],
  ['lampRoundFloor', '둥근 플로어 스탠드', 'lighting', ['living', 'bedroom'], '', 0, 1, 0, '조명 장스탠드 lamp'],
  ['lampSquareFloor', '네모 플로어 스탠드', 'lighting', ['living', 'bedroom'], '', 0, 1, 0, '조명 장스탠드 lamp'],
  ['lampSquareCeiling', '천장 조명', 'lighting', ['living', 'bedroom', 'kitchen'], '', 'ceil', 1, 0, '조명 천장등 펜던트 lamp'],
  ['ceilingFan', '실링팬', 'appliance', ['living', 'bedroom'], '', 'ceil', 1, 0, '천장 선풍기 fan'],
  ['pottedPlant', '큰 화분', 'decor', ['living'], '', 0, 1, 0, '식물 나무 plant 화초'],
  ['plantSmall1', '작은 화분 1 (탁자 위)', 'decor', ['living', 'study'], '', 74, 1, 0, '식물 plant 다육'],
  ['plantSmall2', '작은 화분 2 (탁자 위)', 'decor', ['living', 'study'], '', 74, 1, 0, '식물 plant 다육'],
  ['plantSmall3', '작은 화분 3 (탁자 위)', 'decor', ['living', 'study'], '', 74, 1, 0, '식물 plant 다육'],
  ['rugRectangle', '네모 러그', 'decor', ['living', 'bedroom'], 'floor', 0, 1, 0, '카펫 깔개 rug'],
  ['rugRounded', '둥근 모서리 러그', 'decor', ['living', 'bedroom'], 'floor', 0, 1, 0, '카펫 깔개 rug'],
  ['rugRound', '원형 러그', 'decor', ['living', 'bedroom'], 'floor', 0, 1, 0, '카펫 깔개 rug 동그란'],
  ['rugSquare', '정사각 러그', 'decor', ['living', 'bedroom'], 'floor', 0, 1, 0, '카펫 깔개 rug'],
  ['bench', '나무 벤치', 'furniture', ['living', 'entry'], '', 0, 1, 45, '의자 긴의자 bench'],
  ['benchCushion', '쿠션 벤치', 'furniture', ['living', 'entry'], '', 0, 1, 45, '의자 긴의자 bench'],
  ['benchCushionLow', '낮은 쿠션 벤치', 'furniture', ['living', 'entry', 'bedroom'], '', 0, 1, 36, '의자 침대 끝 bench'],
  // 서재
  ['desk', '나무 책상', 'furniture', ['study'], 'wall', 0, 74 / 69, 0, '책상 desk 공부'],
  ['deskCorner', '코너 책상', 'furniture', ['study'], 'wall', 0, 74 / 69, 0, '책상 desk ㄱ자 L자'],
  ['chairDesk', '사무용 의자', 'furniture', ['study'], 'seat', 0, 1, 48, '의자 chair 바퀴 컴퓨터'],
  ['bookcaseOpen', '오픈 책장', 'furniture', ['study', 'living'], 'wall', 0, 1, 0, '책장 선반 shelf'],
  ['bookcaseOpenLow', '낮은 오픈 책장', 'furniture', ['study', 'living'], 'wall', 0, 1, 0, '책장 선반 shelf'],
  ['bookcaseClosed', '책장', 'furniture', ['study', 'living'], 'wall', 0, 1, 0, '책장 선반 shelf'],
  ['bookcaseClosedDoors', '문 달린 책장', 'furniture', ['study', 'living'], 'wall', 0, 1, 0, '책장 수납장 cabinet'],
  ['bookcaseClosedWide', '넓은 책장', 'furniture', ['study', 'living'], 'wall', 0, 1, 0, '책장 선반 shelf'],
  ['books', '책 더미 (책상 위)', 'decor', ['study'], '', 74, 1, 0, '책 book'],
  ['computerScreen', '모니터 (책상 위)', 'appliance', ['study'], '', 74, 1, 0, '컴퓨터 pc 화면 monitor'],
  ['computerKeyboard', '키보드 (책상 위)', 'appliance', ['study'], '', 74, 1, 0, '컴퓨터 pc keyboard'],
  ['computerMouse', '마우스 (책상 위)', 'appliance', ['study'], '', 74, 1, 0, '컴퓨터 pc mouse'],
  ['laptop', '노트북 (책상 위)', 'appliance', ['study'], '', 74, 1, 0, '컴퓨터 pc laptop'],
  // 주방·식당
  ['table', '나무 식탁', 'furniture', ['kitchen'], 'table', 0, 74 / 59, 0, '식탁 테이블 table'],
  ['tableCloth', '식탁보 덮은 식탁', 'furniture', ['kitchen'], 'table', 0, 74 / 59, 0, '식탁 테이블 table'],
  ['tableGlass', '유리 식탁', 'furniture', ['kitchen'], 'table', 0, 74 / 59, 0, '식탁 테이블 유리 glass'],
  ['tableCross', '엑스 다리 식탁', 'furniture', ['kitchen'], 'table', 0, 74 / 63, 0, '식탁 테이블 table'],
  ['tableCrossCloth', '식탁보 엑스 다리 식탁', 'furniture', ['kitchen'], 'table', 0, 74 / 63, 0, '식탁 테이블 table'],
  ['chair', '나무 의자', 'furniture', ['kitchen', 'study'], 'seat', 0, 1, 45, '의자 chair 식탁'],
  ['chairCushion', '쿠션 의자', 'furniture', ['kitchen', 'study'], 'seat', 0, 1, 45, '의자 chair 식탁'],
  ['chairRounded', '둥근 등 의자', 'furniture', ['kitchen', 'study'], 'seat', 0, 1, 45, '의자 chair 식탁'],
  ['stoolBar', '바 의자', 'furniture', ['kitchen'], 'seat', 0, 1, 72, '스툴 의자 바 bar'],
  ['stoolBarSquare', '네모 바 의자', 'furniture', ['kitchen'], 'seat', 0, 1, 70, '스툴 의자 바 bar'],
  ['kitchenBar', '바 테이블', 'furniture', ['kitchen'], 'table', 0, 1, 0, '아일랜드 홈바 bar'],
  ['kitchenBarEnd', '바 테이블 끝', 'furniture', ['kitchen'], 'table', 0, 1, 0, '아일랜드 홈바 bar'],
  ['kitchenCabinet', '주방 하부장', 'furniture', ['kitchen'], 'wall', 0, 90 / 81, 0, '싱크대 조리대 수납 cabinet'],
  ['kitchenCabinetDrawer', '서랍 하부장', 'furniture', ['kitchen'], 'wall', 0, 90 / 81, 0, '싱크대 조리대 서랍 cabinet'],
  ['kitchenCabinetCornerInner', '코너 하부장', 'furniture', ['kitchen'], 'wall', 0, 90 / 81, 0, '싱크대 조리대 ㄱ자 cabinet'],
  ['kitchenCabinetCornerRound', '둥근 끝 하부장', 'furniture', ['kitchen'], 'wall', 0, 90 / 81, 0, '싱크대 조리대 cabinet'],
  ['kitchenSink', '개수대', 'furniture', ['kitchen'], 'wall', 0, 90 / 81, 0, '싱크대 설거지 sink'],
  ['kitchenStove', '가스레인지 오븐', 'appliance', ['kitchen'], 'wall', 0, 90 / 81, 0, '화구 레인지 오븐 stove'],
  ['kitchenStoveElectric', '전기레인지', 'appliance', ['kitchen'], 'wall', 0, 90 / 81, 0, '인덕션 하이라이트 stove'],
  ['kitchenCabinetUpper', '상부장 한 칸', 'furniture', ['kitchen'], 'wall', 150, 1, 0, '찬장 수납 upper'],
  ['kitchenCabinetUpperDouble', '상부장 두 칸', 'furniture', ['kitchen'], 'wall', 150, 1, 0, '찬장 수납 upper'],
  ['kitchenCabinetUpperLow', '낮은 상부장', 'furniture', ['kitchen'], 'wall', 185, 1, 0, '찬장 수납 후드 upper'],
  ['kitchenCabinetUpperCorner', '코너 상부장', 'furniture', ['kitchen'], 'wall', 150, 1, 0, '찬장 수납 upper'],
  ['kitchenFridge', '양문 냉장고', 'appliance', ['kitchen'], 'wall', 0, 1, 0, '냉장고 fridge'],
  ['kitchenFridgeSmall', '작은 냉장고', 'appliance', ['kitchen'], 'wall', 0, 1, 0, '냉장고 fridge 원룸'],
  ['kitchenFridgeBuiltIn', '빌트인 냉장고', 'appliance', ['kitchen'], 'wall', 0, 1, 0, '냉장고 fridge 붙박이'],
  ['kitchenMicrowave', '전자레인지 (조리대 위)', 'appliance', ['kitchen'], '', 90, 1, 0, '레인지 microwave'],
  ['kitchenCoffeeMachine', '커피 머신 (조리대 위)', 'appliance', ['kitchen'], '', 90, 1, 0, '커피 coffee 에스프레소'],
  ['kitchenBlender', '믹서기 (조리대 위)', 'appliance', ['kitchen'], '', 90, 1, 0, '블렌더 blender'],
  ['trashcan', '휴지통', 'decor', ['kitchen', 'study', 'bath'], '', 0, 1, 0, '쓰레기통 trash'],
  // 욕실·세탁
  ['toilet', '양변기', 'furniture', ['bath'], 'wall', 0, 1, 0, '변기 화장실 toilet'],
  ['bathtub', '다리 달린 욕조', 'furniture', ['bath'], 'wall', 0, 1, 0, '욕조 목욕 bathtub'],
  ['shower', '샤워 부스', 'furniture', ['bath'], 'wall', 0, 1, 0, '샤워 shower'],
  ['bathroomSink', '받침 세면대', 'furniture', ['bath'], 'wall', 0, 1, 0, '세면대 sink 세수'],
  ['bathroomCabinet', '욕실 벽장', 'furniture', ['bath'], 'wall', 120, 1, 0, '수납 거울장 cabinet'],
  ['bathroomMirror', '욕실 거울', 'decor', ['bath'], 'wall', 100, 1, 0, '거울 mirror'],
  ['washer', '드럼 세탁기', 'appliance', ['laundry', 'bath'], 'wall', 0, 1, 0, '세탁기 빨래 washer'],
  ['dryer', '건조기 (Kenney)', 'appliance', ['laundry'], 'wall', 0, 1, 0, '건조기 빨래 dryer'],
  ['washerDryerStacked', '세탁기 + 건조기', 'appliance', ['laundry'], 'wall', 0, 1, 0, '세탁기 건조기 겹쳐 washer dryer'],
  // 현관·기타
  ['coatRackStanding', '스탠드 옷걸이', 'furniture', ['entry', 'bedroom'], '', 0, 1, 0, '옷걸이 행거 coat'],
  ['coatRack', '벽 옷걸이', 'furniture', ['entry'], 'wall', 140, 1, 0, '옷걸이 후크 coat'],
  ['cardboardBoxClosed', '택배 상자', 'decor', ['entry'], '', 0, 1, 0, '박스 상자 이사 box'],
  ['cardboardBoxOpen', '열린 상자', 'decor', ['entry'], '', 0, 1, 0, '박스 상자 이사 box'],
]
const CEIL = 250 // 천장 높이(기본 벽 높이). 천장 조명·실링팬은 위 끝을 여기에 맞춘다

function parseMtl(file) {
  const out = {}
  let cur = null
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const s = line.trim().split(/\s+/)
    if (s[0] === 'newmtl') cur = s[1]
    else if (s[0] === 'Kd' && cur) out[cur] = s.slice(1, 4).map(Number)
  }
  return out
}
const hex = (c) => '#' + c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')

function parseObj(file) {
  const V = [], groups = new Map() // 재질 이름 → 삼각형 [i,j,k]
  let mat = 'default'
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const s = line.trim().split(/\s+/)
    if (s[0] === 'v') V.push(s.slice(1, 4).map(Number))
    else if (s[0] === 'usemtl') mat = s[1]
    else if (s[0] === 'f') {
      const idx = s.slice(1).map((q) => { const n = parseInt(q.split('/')[0], 10); return n < 0 ? V.length + n : n - 1 })
      if (!groups.has(mat)) groups.set(mat, [])
      for (let k = 1; k + 1 < idx.length; k++) groups.get(mat).push([idx[0], idx[k], idx[k + 1]]) // 다각형은 부채꼴로 나눈다
    }
  }
  return { V, groups }
}

// 모델 → 상자 몇 개: 작은 칸(복셀)으로 나눠 겉면이 지나는 칸을 칠하고, 바깥에서 닿지 않는 칸(속)도 채운 뒤
// 붙어 있는 칸을 큰 상자로 묶는다(x → z → y 순서로 늘림). 큰 상자부터 최대 MAX_BOXES개.
const MAX_BOXES = 40
const COVER = [], STATS = []
function voxelBoxes(Q, mats, mtl) {
  const mn = [0, 1, 2].map((i) => Math.min(...Q.map((p) => p[i]))), mx = [0, 1, 2].map((i) => Math.max(...Q.map((p) => p[i])))
  const size = mx.map((v, i) => Math.max(0.5, v - mn[i]))
  const N = size.map((s) => Math.max(1, Math.min(28, Math.round(s / 4)))) // 칸 하나 4cm 안팎, 축마다 28칸까지
  const cell = size.map((s, i) => s / N[i])
  const at = (x, y, z) => (y * N[2] + z) * N[0] + x
  const solid = new Uint8Array(N[0] * N[1] * N[2]), matOf = new Map()
  const cellOf = (p) => [0, 1, 2].map((i) => Math.min(N[i] - 1, Math.max(0, Math.floor((p[i] - mn[i]) / cell[i]))))
  for (const [m, tris] of mats) for (const [a, b, c] of tris) {
    const A = Q[a], B = Q[b], C = Q[c]
    const edge = Math.max(...[[A, B], [B, C], [C, A]].map(([p, q]) => Math.max(...[0, 1, 2].map((i) => Math.abs(p[i] - q[i]) / cell[i]))))
    const n = Math.max(1, Math.ceil(edge * 2))
    // 위를 보는 면의 색을 더 쳐준다 (위에서 보는 일이 많아서, 이불·상판 색이 상자 색이 되게)
    const nrm = [(B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])]
    const up = nrm[1] / (Math.hypot(...nrm) || 1) > 0.5 ? 4 : 1
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const u = i / n, v = j / n, w = 1 - u - v
      const [x, y, z] = cellOf([0, 1, 2].map((k) => A[k] * w + B[k] * u + C[k] * v))
      const k = at(x, y, z); solid[k] = 1
      const cnt = matOf.get(k) ?? new Map(); cnt.set(m, (cnt.get(m) ?? 0) + up); matOf.set(k, cnt)
    }
  }
  // 바깥 채우기: 테두리 밖에서 빈 칸으로만 들어가 닿는 곳이 바깥. 나머지 빈 칸은 속이다
  const outside = new Uint8Array(solid.length), stack = []
  const push = (x, y, z) => { if (x < 0 || y < 0 || z < 0 || x >= N[0] || y >= N[1] || z >= N[2]) return; const k = at(x, y, z); if (solid[k] || outside[k]) return; outside[k] = 1; stack.push([x, y, z]) }
  for (let x = 0; x < N[0]; x++) for (let y = 0; y < N[1]; y++) for (let z = 0; z < N[2]; z++) if (x === 0 || y === 0 || z === 0 || x === N[0] - 1 || y === N[1] - 1 || z === N[2] - 1) push(x, y, z)
  while (stack.length) { const [x, y, z] = stack.pop(); push(x + 1, y, z); push(x - 1, y, z); push(x, y + 1, z); push(x, y - 1, z); push(x, y, z + 1); push(x, y, z - 1) }
  const fill = solid.map((s, k) => (s || !outside[k] ? 1 : 0))
  // 큰 상자로 묶기
  const used = new Uint8Array(fill.length), boxes = []
  for (let y = 0; y < N[1]; y++) for (let z = 0; z < N[2]; z++) for (let x = 0; x < N[0]; x++) {
    if (!fill[at(x, y, z)] || used[at(x, y, z)]) continue
    const free = (x0, x1, y0, y1, z0, z1) => { for (let yy = y0; yy <= y1; yy++) for (let zz = z0; zz <= z1; zz++) for (let xx = x0; xx <= x1; xx++) { const k = at(xx, yy, zz); if (!fill[k] || used[k]) return false } return true }
    let x1 = x; while (x1 + 1 < N[0] && free(x1 + 1, x1 + 1, y, y, z, z)) x1++
    let z1 = z; while (z1 + 1 < N[2] && free(x, x1, y, y, z1 + 1, z1 + 1)) z1++
    let y1 = y; while (y1 + 1 < N[1] && free(x, x1, y1 + 1, y1 + 1, z, z1)) y1++
    const cnt = new Map()
    for (let yy = y; yy <= y1; yy++) for (let zz = z; zz <= z1; zz++) for (let xx = x; xx <= x1; xx++) {
      const k = at(xx, yy, zz); used[k] = 1
      for (const [m, c] of matOf.get(k) ?? []) cnt.set(m, (cnt.get(m) ?? 0) + c)
    }
    const main = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? mats[0][0]
    const bx0 = mn[0] + x * cell[0], bx1 = mn[0] + (x1 + 1) * cell[0], by0 = mn[1] + y * cell[1], by1 = mn[1] + (y1 + 1) * cell[1], bz0 = mn[2] + z * cell[2], bz1 = mn[2] + (z1 + 1) * cell[2]
    boxes.push({ x: r1((bx0 + bx1) / 2), z: r1((bz0 + bz1) / 2), y: r1(by0), w: r1(bx1 - bx0), d: r1(bz1 - bz0), h: r1(by1 - by0), color: hex(mtl[main] ?? [0.8, 0.8, 0.8]), vol: (bx1 - bx0) * (by1 - by0) * (bz1 - bz0) })
  }
  boxes.sort((a, b) => b.vol - a.vol)
  const all = boxes.reduce((s, b) => s + b.vol, 0), kept = boxes.slice(0, MAX_BOXES).reduce((s, b) => s + b.vol, 0)
  COVER.push(kept / all); STATS.push([boxes.length, kept / all])
  return boxes.slice(0, MAX_BOXES).map(({ vol, ...b }) => b)
}

const b64 = (typed) => Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength).toString('base64')
const r1 = (v) => Math.round(v * 10) / 10

const out = []
let totalTris = 0
for (const [name, ko, category, rooms, role, liftIn, ys, seat, tags] of ITEMS) {
  const objFile = path.join(DIR, `${name}.obj`)
  const { V, groups } = parseObj(objFile)
  const mtl = parseMtl(path.join(DIR, `${name}.mtl`))
  // 18cm 단위, y축 180도 회전(x→-x, z→-z), 높이 배율
  const P = V.map(([x, y, z]) => [-x * UNIT, y * UNIT * ys, -z * UNIT])
  const mn = [0, 1, 2].map((i) => Math.min(...P.map((p) => p[i]))), mx = [0, 1, 2].map((i) => Math.max(...P.map((p) => p[i])))
  const mh = mx[1] - mn[1]
  const lift = liftIn === 'ceil' ? CEIL - mh : liftIn
  const cx = (mn[0] + mx[0]) / 2, cz = (mn[2] + mx[2]) / 2
  const Q = P.map(([x, y, z]) => [x - cx, y - mn[1] + lift, z - cz])
  const w = Math.round(mx[0] - mn[0]), d = Math.round(mx[2] - mn[2]), h = Math.round(lift + mh)
  const mats = [...groups.entries()]
  const boxes = voxelBoxes(Q, mats, mtl)
  // 모양: 점은 0.1cm 정수(Int16), 면은 재질마다 Uint16 번호
  const pos = new Int16Array(Q.length * 3)
  Q.forEach((p, i) => { for (let k = 0; k < 3; k++) pos[i * 3 + k] = Math.round(p[k] * 10) })
  const parts = mats.map(([m, tris]) => ({ color: hex(mtl[m] ?? [0.8, 0.8, 0.8]), idx: b64(Uint16Array.from(tris.flat())) }))
  const tris = mats.reduce((s, [, t]) => s + t.length, 0)
  totalTris += tris
  // 대표 색: 가장 면이 많은 재질
  const color = parts.length ? hex(mtl[[...mats].sort((a, b) => b[1].length - a[1].length)[0][0]] ?? [0.8, 0.8, 0.8]) : '#cccccc'
  // 대표 색 상자는 색을 적지 않는다 → 가구 색을 바꾸면 이 상자들이 따라간다 (모델도 대표 색 재질이 따라간다)
  for (const b of boxes) if (b.color === color) delete b.color
  out.push({ id: `k_${name}`, src: name, name: ko, category, rooms, role, seat, tags, w, d, h, color, boxes, model: { pos: b64(pos), parts, tris } })
}

const header = `// 자동 생성 파일: node tools/kenney-import.mjs <Models 폴더> 로 다시 만든다. 손으로 고치지 않는다.
// 출처: Kenney Furniture Kit (Furniture Pack 1.0), www.kenney.nl — CC0 1.0 (퍼블릭 도메인). docs/CREDITS.md 참고.
// 모델 ${out.length}개, 삼각형 모두 ${totalTris}개. 점은 0.1cm 단위 Int16, 면은 Uint16 번호 (base64).
import type { KenneyItem } from './types.ts'

export const KENNEY_ITEMS: KenneyItem[] = ${JSON.stringify(out, null, 0).replace(/\},\{"id"/g, '},\n{"id"')}
`
fs.mkdirSync(new URL('.', OUT), { recursive: true })
fs.writeFileSync(OUT, header)
console.log(`상자가 덮는 부피(가장 낮은 것): ${Math.round(Math.min(...COVER) * 100)}%, 평균 ${Math.round(COVER.reduce((a, b) => a + b, 0) / COVER.length * 100)}%`)
out.forEach((o, i) => { if (STATS[i][0] > MAX_BOXES) console.log(o.src, STATS[i][0], Math.round(STATS[i][1] * 100) + "%") })
console.log(`모델 ${out.length}개, 삼각형 ${totalTris}개, 파일 ${Math.round(fs.statSync(OUT).size / 1024)}KB`)
