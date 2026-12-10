# 데이터 출처와 라이선스

이 저장소는 비공식·비영리 팬 프로젝트입니다. 코드와 데이터는 출처에 따라 서로 다른 조건을 따릅니다.

## Morimens.Info.kr 데이터 (CC BY-NC-SA 4.0)

**Morimens.Info.kr 기여자가 작성한 《망각전야》 커뮤니티 데이터·콘텐츠를 포함합니다: https://github.com/Morimenz-kr/Morimens.Info.kr**

- 라이선스: [Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-nc-sa/4.0/) (`CC-BY-NC-SA-4.0`)
- 원본 라이선스 안내: [Morimens.Info.kr DATA-LICENSE.md](https://github.com/Morimenz-kr/Morimens.Info.kr/blob/main/DATA-LICENSE.md)
- 사용하는 자료: 각성체·명륜·비밀계약 목록과 한국어 이름·효과 문구, 레벨별 스탯, 명륜 주인·주스탯, 추천 세팅(`character_settings`), 파티 태그(`party_builder_rules`), 융재금구 클리어 기록(공개 API)
- 바꾼 점: 이 앱의 형식으로 변환하고, 기존 ID에 연결하고, SKeyDB 자료와 합치고, 클리어 기록을 집계했습니다. 원본 내용을 고쳐 쓰지 않았습니다.

이 자료를 담은 아래 파일은 원본과 같은 **CC BY-NC-SA 4.0**으로 공유합니다. 이 파일들에는 저장소의 MIT 라이선스가 적용되지 않습니다.

| 파일 | 내용 |
|---|---|
| `db/awakeners.json`, `db/wheels.json`, `db/covenants.json` | Info.kr 자료를 변환해 SKeyDB 자료와 합친 캐릭터 DB |
| `db/kr-names.json` | 한국어 이름과 ID 대응표 |
| `db/usage-stats.json` | 융재금구 클리어 요약 |
| `db/build-report.json` | Info.kr 자료와 기존 자료의 차이 기록 |
| `public/dtide/` | 융재금구 클리어 기록 집계 |

- 상업적으로 이용할 수 없습니다.
- 이 프로젝트는 Morimens.Info.kr이나 그 기여자의 보증·후원을 받지 않았습니다.
- 원작자가 수정이나 삭제를 원하면 저장소 이슈로 알려 주세요. 바로 반영하겠습니다.

## Morimens.Info.kr 코드 (PolyForm Noncommercial 1.0.0)

Info.kr 코드를 옮겨 온 파일은 파일 머리말에 원본 위치와 아래 고지를 적고, MIT가 아닌 원본 라이선스를 따릅니다.

Required Notice: Copyright 2026 Morimenz-kr and Morimens.Info.kr contributors.
라이선스: https://polyformproject.org/licenses/noncommercial/1.0.0

## SKeyDB 데이터

`db/legacy/`와 posse 자료는 [SKeyDB](https://github.com/dansa/SKeyDB)(dansa)의 데이터이며 SKeyDB의 데이터 라이선스(CC BY-NC-SA 4.0)를 따릅니다.

## 게임 자료

《망각전야》(Morimens)의 명칭, 캐릭터·카드 아트, 아이콘, 인게임 원문 등 게임 자료의 권리는 Qookka Games와 각 권리자에게 있습니다. 이미지는 빌드할 때 받아 쓰며 저장소에 포함하지 않습니다. 위 라이선스는 이런 게임 자료에 적용되지 않습니다.

## 코드

그 밖의 코드는 [MIT](LICENSE)입니다 (원본: [flinlabs/morimens-team-builder](https://github.com/flinlabs/morimens-team-builder)).
