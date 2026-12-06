# 출처 (에셋·라이선스)

아르키 빌드는 **무료로 쓸 수 있는 에셋만** 씁니다. 지금 들어 있는 것은 아래와 같습니다.

| 에셋 | 만든 곳 | 라이선스 | 어디에 | 몇 개 |
|---|---|---|---|---|
| 기본 상자 가구 (침대·소파·계단 등) | 아르키 빌드 | 우리 코드 | `src/interior/catalog.ts`, `src/interior/v2/catalog2.ts` | 32종 |
| Kenney Furniture Kit (Furniture Pack 1.0) | Kenney (www.kenney.nl) | **CC0 1.0** (퍼블릭 도메인) | `src/interior/v2/kenney/kenneyData.ts` | 99종 |

## Kenney Furniture Kit

- 원본: https://kenney.nl/assets/furniture-kit
- 받은 곳: https://opengameart.org/content/furniture-kit (Kenney가 직접 올린 같은 팩, `kenney_furniturePack.zip`)
- 라이선스 원문: `src/interior/v2/kenney/LICENSE-Kenney.txt`
  - "This content is free to use in personal, educational and commercial projects."
  - 출처 표기는 의무가 아니지만 남겨 둡니다. 앱의 가구 모아보기 칸 아래에도 적었습니다.
- 가져오는 방법: `node tools/kenney-import.mjs <압축 푼 폴더>/Models`
  - OBJ 모델 120개 중 벽·바닥·문 조각(아르키 빌드의 벽·문 도구로 만든다)과 겹치는 것을 빼고 99개를 가져왔습니다.
  - 단위를 cm로 바꾸고(1칸 = 18cm), 앞면을 +z로 돌리고, 바닥 가운데를 기준으로 맞췄습니다.
  - 책상·식탁(74cm)과 주방 하부장(90cm)은 높이만 맞췄습니다. 책상·조리대 위 소품, 벽걸이, 천장 조명은 그 높이만큼 띄웠습니다.
  - 충돌·자리 계산·CAD에 쓰는 상자(가구마다 최대 40개)는 모델을 작은 칸으로 나눠 자동으로 만듭니다.
  - 내보내기(이미지·스프라이트·GLB·OBJ·도면)에는 모델이 그대로 들어갑니다. 내보낸 파일도 CC0라 자유롭게 쓸 수 있습니다.
- 앱 안 표시: 모아보기와 왼쪽 목록에서 **K** 표시가 붙은 가구입니다.

## 쓰지 않는 것

- 출처 표기가 의무인 CC-BY, 상업 금지(NC), 다른 게임에서 뽑아낸 모델은 넣지 않습니다.
- 실제 브랜드 디자인을 그대로 본뜬 모델은 넣지 않습니다.
