# 캐릭터 DB (Info.kr 기반)

덱 추천이 쓰는 `db/awakeners.json`, `db/wheels.json`, `db/covenants.json`은 `scripts/build-db.mjs`가 Morimens.Info.kr 자료로 만들어요 (`npm run sync:db`).

## 어디서 무엇을 가져오나

| 항목 | 출처 |
|---|---|
| 어떤 각성체·명륜·비밀계약이 있는지 | Info.kr (`character_manifest`, `wheel_list`, `covenant_list`) |
| 영역·클래스·등급, 레벨별 스탯 | Info.kr (`character_manifest`, `character_growth`) |
| 명륜 주인·주스탯 | Info.kr (`wheel_list`). Info.kr에 주인이 비어 있는 14개는 기존 값을 유지 |
| 한국어 이름, 스킬·돌파·특성·명륜·계약 효과 문구 | Info.kr |
| 추천 세팅 (`infoKrBuild`) | Info.kr `character_settings` (아카라이브 공략 기반) |
| 영어 이름, 검색 태그, 영어 스킬 템플릿, SKeyDB 빌드, 라인업 코드 | `db/legacy/` (마지막 SKeyDB 스냅샷, 고정) |
| 역할·시너지 주석 | 기존 기록에 들어 있는 주석, 새 캐릭터는 `annotations/awakeners.json` |

- 기존 ID(`awakener-0001` 등)는 그대로 유지해요. 저장된 보유 기록과 주석이 그대로 붙어 있어요.
- Info.kr에 새로 생긴 캐릭터·명륜·계약은 `ikr-` ID로 자동 추가되고, 이미지는 Info.kr 이미지를 받아요.
- 새 캐릭터는 Info.kr 추천 세팅을 바로 빌드로 써요. 기존 캐릭터는 아직 SKeyDB 빌드를 쓰고, Info.kr 세팅으로 바꾸는 건 추천 결과를 비교한 뒤 따로 진행해요.
- 아무도 역할 주석을 달지 않은 새 캐릭터는 클래스와 Info.kr 태그(`party_builder_rules`)로 역할을 자동 추정해요(`annotation.estimated: true`). 기존 63명으로 시험하면 추정한 역할의 78%가 실제 주석에 들어 있고, 첫 번째 역할은 63명 중 31명이 일치해요. `annotations/awakeners.json`에 직접 쓴 주석이 생기면 그걸 써요.
- `db/build-report.json`에 새 항목과, Info.kr과 기존 값이 다른 곳(현재 6건)이 기록돼요.

## 자동 갱신

`.github/workflows/sync-character-db.yml`이 매일 05:00(KST)에 DB를 다시 만들어요. 바뀐 게 있으면 전체 테스트를 돌리고, 통과할 때만 커밋해요. 커밋되면 Vercel이 다시 배포해요. 실패하면 GitHub가 저장소 주인에게 메일을 보내고 아무것도 바뀌지 않아요.

## 명령

```
npm run sync:db          # Info.kr에서 받아 db/*.json 다시 만들기
npm run sync:db:check    # 커밋된 db가 최신인지 확인 (다르면 실패)
node scripts/build-db.mjs --from <Info.kr 클론>   # 로컬 클론에서 읽기
```

`npm run sync`(SKeyDB)는 이제 `db/legacy/`만 갱신해요. 평소에는 쓸 일이 없어요.
