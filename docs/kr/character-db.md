# 캐릭터 DB (Info.kr 기반)

덱 추천이 쓰는 `db/awakeners.json`, `db/wheels.json`, `db/covenants.json`은 `scripts/build-db.mjs`가 Morimens.Info.kr의 공개 데이터를 이 앱의 형식으로 변환해 만들어요 (`npm run sync:db`).

> **출처:** Morimens.Info.kr 기여자가 작성한 《망각전야》 커뮤니티 데이터·콘텐츠를 포함합니다: https://github.com/Morimenz-kr/Morimens.Info.kr
> 원본 라이선스는 CC BY-NC-SA 4.0이고, 변환한 파일도 같은 라이선스로 공유해요. 비상업으로만 쓰고, Morimens.Info.kr의 보증을 받은 프로젝트가 아니에요. 자세한 내용은 [`DATA-LICENSE.md`](../../DATA-LICENSE.md).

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
- 새 캐릭터는 Info.kr 추천 세팅을 바로 빌드로 써요. 기존 캐릭터의 명륜 추천에 Info.kr 세팅을 쓰는 방법은 아래 "추천 엔진"에 있어요.
- 아무도 역할 주석을 달지 않은 새 캐릭터는 클래스와 Info.kr 태그(`party_builder_rules`)로 역할을 자동 추정해요(`annotation.estimated: true`). 기존 63명으로 시험하면 추정한 역할의 78%가 실제 주석에 들어 있고, 첫 번째 역할은 63명 중 31명이 일치해요. `annotations/awakeners.json`에 직접 쓴 주석이 생기면 그걸 써요.
- `db/build-report.json`에 새 항목과, Info.kr과 기존 값이 다른 곳(현재 6건)이 기록돼요.

## 추천 엔진이 쓰는 방식

**효과 판단은 한국어 문구로 해요.** 명륜이 어떤 역할에 맞는지(딜·실드·광기·드로우 등)는 `lib/wheel-fit.ts`의 `TEXT_PURPOSE_KO`가 Info.kr 한국어 효과 문구(`descriptionKo`)를 읽어 정해요. 한국어 문구가 없는 명륜만 영어 규칙을 써요. 둘 다 있는 153개 중 136개에서 영어 규칙과 결과가 같고, 나머지는 대부분 영어 규칙이 놓친 경우예요(치명타 표기, "HP의 N%를 회복" 같은 문장). "광기 폭발"은 스킬 이름이라 광기 획득으로 세지 않아요. 팀 유일 비밀계약도 "파티 유일/팀 유일" 문구로 찾아요. 영어 규칙이 놓치던 3개(달을 만들다, 불운의 재림, 살아 있는 의지)도 이제 잡혀요.

**명륜 추천은 Info.kr 세팅이 먼저예요.** 역할에 맞는 Info.kr 세팅(딜러/서포터 등 라벨로 고름)의 주력 명륜을 Mythag BiS보다 앞에 두고, 대체 명륜은 BiS 목록 뒤에 둬요. 다른 캐릭터의 전용 명륜은 Info.kr 추천에서 빼요. 실제 클리어에서 그런 조합은 거의 안 쓰이고(예: 미리암 공략은 머피 전용 "어둠 속의 안식"을 적지만, 클리어의 36%는 본인 전용 "신앙의 힘", 0%가 그 명륜), 같은 라인업의 주인에게서 전용 명륜을 뺏을 수 있어서예요. Info.kr 대체 명륜은 다른 팀원에게 먼저 예약되지 않아요(대체 명륜은 "없을 때 쓸 것"이라서요).

**비밀계약 추천은 BiS 그대로예요.** Info.kr 계약을 앞에 넣어도, 뒤에 붙여도 실제 클리어와의 일치도가 조금 떨어졌어요.

### 바꾸기 전 검증 (75시즌 융재금구 클리어 기준)

| 지표 | 기존 | 변경 후 |
|---|---|---|
| Info.kr 첫 명륜이 실제 많이 쓰인 상위 3개에 드는 캐릭터 | BiS 32/62 | Info.kr 39/62 |
| 추천된 명륜이 실제 클리어에서 쓰인 비율 (보유 일부 로스터 40개 + 전체 보유 2개) | 67% | 69% |
| 추천된 명륜의 평균 사용 비율 | 7.5% | 8.4% |
| 전체 보유 로스터에서 명륜 평균 사용 비율 | 16.7% | 17.6% |
| 비밀계약 평균 사용 비율 | 28.3% | 28.3% (변화 없음) |

- 파티 구성(4인 조합)은 42개 경우 모두 그대로이고, 명륜 배정만 바뀌어요(924건 중 317건).
- 한국어 효과 판단만으로 바뀐 명륜 배정은 924건 중 8건이에요.

## 자동 갱신

`.github/workflows/sync-character-db.yml`이 매일 05:00(KST)에 DB를 다시 만들어요. 바뀐 게 있으면 전체 테스트를 돌리고, 통과할 때만 커밋해요. 커밋되면 Vercel이 다시 배포해요. 실패하면 GitHub가 저장소 주인에게 메일을 보내고 아무것도 바뀌지 않아요.

## 명령

```
npm run sync:db          # Info.kr에서 받아 db/*.json 다시 만들기
npm run sync:db:check    # 커밋된 db가 최신인지 확인 (다르면 실패)
node scripts/build-db.mjs --from <Info.kr 클론>   # 로컬 클론에서 읽기
```

`npm run sync`(SKeyDB)는 이제 `db/legacy/`만 갱신해요. 평소에는 쓸 일이 없어요.
