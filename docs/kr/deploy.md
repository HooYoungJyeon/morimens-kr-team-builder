# 배포하기 (Vercel)

이 앱은 팀 생성을 서버 API(`/api/generate`, `/api/score-team`)에서 하므로 GitHub Pages 같은 정적 호스팅에는 그대로 올릴 수 없다. Vercel 무료(Hobby) 플랜을 쓴다. Hobby 플랜은 비상업 용도만 허용하며, 이 저장소의 데이터 라이선스(CC BY-NC-SA)와도 맞다.

## 처음 한 번

1. <https://vercel.com/new> 에서 GitHub 계정으로 로그인한다.
2. `morimens-kr-team-builder` 저장소를 Import 한다. 프레임워크는 Next.js로 자동 인식된다.
3. 설정은 기본값 그대로 Deploy 한다. 한국어 기본값은 `.env.production`(`APP_LOCALE=ko`)에 들어 있어서 환경 변수를 따로 넣을 필요가 없다. 영어로 띄우려면 Vercel 환경 변수에 `APP_LOCALE=en`을 넣는다.
4. 빌드 전에 `prebuild`가 SKeyDB에서 그림 파일을 받아 온다.

이후에는 `main`에 푸시할 때마다 자동으로 다시 배포된다. 다른 브랜치는 미리보기 주소로 배포된다.

## 사용자별 저장

보유 목록, 편성, 설정(실전 통계 반영 포함)은 각 사용자의 브라우저 localStorage에 저장된다. 서버에는 아무것도 저장하지 않는다. 같은 브라우저로 다시 오면 그대로 남아 있고, 다른 기기와는 공유되지 않는다(기기 간 동기화는 로그인 기능이 필요한 후속 범위).

## 데이터 갱신

```bash
npm run sync          # SKeyDB 영문 DB
npm run sync:kr       # 한국어 이름 (db/kr-names.json)
npm run sync:usage    # 실전 클리어 통계 (db/usage-stats.json)
npm test
```

갱신한 `db/*.json`을 커밋해 `main`에 푸시하면 사이트에 반영된다.
