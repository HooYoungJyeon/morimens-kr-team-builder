# 융재금구 통계 페이지 (/stats, /stats/parties)

LaQoos(ZZZ 시유 방어전 통계)를 참고해 만든 융재금구 클리어 통계예요.

## 데이터 흐름

1. `.github/workflows/sync-dtide.yml`이 매일 05:30(KST)에 돌아요. 수동 실행도 가능해요(Actions → Sync D-Tide stats → Run workflow).
2. `scripts/dtide/fetch.mjs`가 Morimens.Info.kr의 공개 API에서 기록을 받아요.
   - `/api/dzone/clears?period=N`: 파티별·구역·등급별 클리어 수 (요청 1회)
   - `/api/dzone/character/{id}/usage?period=N&metadata=1`: 각성체별 표본의 해시만 확인 (작은 요청)
   - 해시가 바뀐 각성체만 전체 표본(약 2MB)을 다시 받아요. 받은 원본은 Actions 캐시에만 두고 저장소에는 올리지 않아요.
   - 요청은 한 번에 하나씩, 사이에 0.4초 쉬어요.
   - 각성체 목록은 Info.kr의 `data/character_manifest.json`에서 읽어서, 새 캐릭터가 추가되면 자동으로 따라가요.
3. `scripts/dtide/build.mjs`가 화면용 작은 파일로 집계해 `public/dtide/`에 써요.
   - `index.json`: 시즌(기수) 목록
   - `catalog.json`: 한국어 이름과 이미지 ID (SKeyDB 이미지와 연결)
   - `<기수>/summary.json`: 구역·등급별 클리어 수, 각성체별 클리어 수, 상위 4,000개 파티
   - `<기수>/settings/<0-15>.json`: 상위 1,500개 파티의 멤버별 돌파·명륜·비밀계약 집계와 클리어 예시
4. 바뀐 내용이 있을 때만 커밋하고, 그 커밋으로 Vercel이 다시 배포해요.

## 숫자 읽는 법

- 클리어 수는 Info.kr이 수집한 기록 기준이에요. 전체 플레이어 수치나 승률이 아니에요.
- 각성체 사용률 = 선택한 구역·등급의 클리어 중 그 각성체가 들어간 비율.
- 돌파·명륜·계약 비율은 그 멤버 기준 표본(각성체당 최대 약 1,500개 세팅 묶음)에서 나온 값이에요.
- 돌파 표기는 Info.kr과 같아요: 0 = 명함, 1~3 = N돌, 4 이상 = 잠재력 N.
- 명륜 "강화 평균"은 명륜 강화 수치의 평균이에요. 명륜 돌파와 스킬 레벨은 원본에 없어요.

## 로컬에서 확인하기

API에 접속할 수 없는 환경에서는 가짜 데이터로 화면을 볼 수 있어요. 가짜 데이터는 `.cache/`에만 쓰고 커밋하지 않아요.

```
node scripts/dtide/fixture.mjs --from <Info.kr 클론> --out .cache/dtide
node scripts/dtide/build.mjs --from <Info.kr 클론> --out /tmp/dtide-preview
```

## 출처와 라이선스

> Morimens.Info.kr 기여자가 작성한 《망각전야》 커뮤니티 데이터·콘텐츠를 포함합니다: https://github.com/Morimenz-kr/Morimens.Info.kr

- 클리어 기록은 Morimens.Info.kr 기여자분들이 수집해 공개한 자료이고, 라이선스는 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)이에요.
- 이 자료로 만든 `public/dtide/` 집계 파일도 같은 CC BY-NC-SA 4.0으로 공유해요 (저장소의 MIT가 적용되지 않아요). `summary.json`에 출처 문구와 라이선스를 함께 넣어요.
- 비상업으로만 운영하고, 통계 페이지 하단에 출처를 표시해요. Morimens.Info.kr의 보증을 받은 사이트가 아니에요.
- `scripts/dtide/usage-codec.mjs`의 `decodeUsage()`는 Info.kr 코드(`js/character-usage-model.mjs`)를 옮겨 온 것이라, 그 파일은 Info.kr 코드 라이선스(PolyForm Noncommercial 1.0.0)와 원저작자 고지를 따라요.
- Info.kr API 비용을 아끼려고 하루 한 번, 바뀐 표본만 받아요.
- 원작자가 수정이나 삭제를 원하면 저장소 이슈로 알려 주세요. 바로 반영할게요.
