# botstudio-admin

[![CI](https://github.com/enwn00/botstudio-admin-public/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/enwn00/botstudio-admin-public/actions/workflows/check.yml)

> **전체에서 맡는 일**
> - 봇 스튜디오(시나리오 + 문서 답 챗봇을 만드는 도구)에서 **관리자 페이지**를 맡습니다 — 시나리오 편집기, 지식 문서, 테스트 대화, 공개 화면입니다.
> - 설계 서비스(`botstudio-api`)만 부릅니다. 공개하면 그쪽이 릴리스를 만들어 대화 실행 서비스로 보냅니다.
> - 고객 화면은 `botstudio-chat` 입니다.
>
> 전체 구조 · 띄우는 법 · 잰 값은 [botstudio-docker README](https://github.com/enwn00/botstudio-docker-public#readme)에 있습니다.

봇 스튜디오의 관리자 페이지(백오피스)입니다. 봇을 만들고, 시나리오를 그리고, 테스트하고, 공개합니다. 챗봇 페이지의 스킨 · 인트로도 여기서 고칩니다.

- Next.js 16(App Router) · React 19 · TypeScript
- 서버는 `botstudio-api` 의 관리자용 API(`/api/v1`)만 부릅니다. 브라우저는 이 앱의 `/api/*` 를 부르고 Next.js 가 서버로 넘깁니다(`next.config.ts`).
- 챗봇 페이지는 다른 저장소(`botstudio-chat`)입니다. 여기서는 [챗봇 페이지 열기] 링크로 주소만 엽니다(`NEXT_PUBLIC_CHAT_URL`).
- 레거시 이관 구성(PHP 판 ↔ Java 판)에서만 화면 왼쪽 아래에 「API 서버: PHP / Java」 토글과 응답한 판(`X-Served-By`)이 보입니다. 켜는 법: 빌드(개발 서버는 띄울 때) 환경에 `NEXT_PUBLIC_LEGACY_SWITCH=1` — 고르면 쿠키 `lm_backend=php|java` 를 쓰고 새로 고칩니다. 값이 없으면 숨깁니다.
- 함께 띄우는 법은 `botstudio-docker` 저장소의 README 를 봅니다. http://localhost:3200

## 구조

```
src/app/                 layout · page · globals.css(색 · 틀 · 공통 부품 · 목록 화면) · editor.css(편집기 · 테스트 대화)
src/components/          Studio(상단 메뉴 · 왼쪽 메뉴) · PageHead(페이지 머리) · pages(목록 화면들) · SkinPage(스킨 · 인트로)
                         NluPages(인텐트 · 엔터티)
                         Modals · Chat(테스트 대화) · RefsTab(규칙 · 참고) · icons
src/components/editor/   Editor · Canvas · Inspector · Panels(테스트 · 문제 · 변수 · AI)
src/lib/                 types · store · actions · api · settings(스킨 · 인트로) · labels(화면 이름) · links(챗봇 페이지 주소)
                         engine · nlu(엔터티 뽑기 · 인텐트 고르기) · rules · graph · catalog · ai · josa
public/prototype-v2.html 화면 시안 v2(비교용 사본)
docker/                  개발용 이미지 · entrypoint
```

## 화면

| 왼쪽 메뉴 | 화면 | 데이터 |
|---|---|---|
| — | 로그인(이메일 · 비밀번호) · 로그아웃. 로그인이 풀리면(401) 로그인 화면으로 돌아간다. 읽기 전용 데모에서는 로그인 없이 열린다 | 서버(세션 쿠키) |
| — | 봇 목록 · 대시보드 | 서버 |
| 봇 설정 | 스킨 · 인트로(색 묶음 · 색 8개 · 둥글기 · 글자 크기 · 인사말 · 빠른 메뉴, 저장 전 미리보기) | 서버(`bots.settings`) — 저장하면 챗봇 페이지에 반영 |
| 대화 설계 | 시나리오 · 모듈(목록 · 편집기 — 「모듈 호출」 노드, 종료 노드의 결과 이름) | 서버 |
| 대화 설계 | 인텐트(예시 문장 · 슬롯 · 간편 답변 · 학습 · 의도 테스트 · 추론 기준) · 엔터티(목록 · 정규식 · 추출 시험) · 변수 | 서버 |
| 대화 설계 | API 도구 | 아직 코드에 넣어 둔 값(`lib/catalog.ts`) — 대화 실행 서비스의 `src/engine/catalog.ts` 와 같은 사본 |
| 대화 설계 | 지식(문서) | 서버 — 올리기 · 고치기 · 공개 · 조각 미리보기 · 검색 시험 |
| 운영 | 테스트 · 배포(평가 세트 · 공개 이력, 릴리스가 대화 실행 서비스에 반영됐는지 · 다시 보내기) | 서버 |
| 운영 | 대화 기록 | 고객과 실제로 나눈 대화 — 처음 한 말, 지나간 길, 결과(시나리오 완료 · 문서로 답함 · 입력 중 멈춤 …), 대화 하나의 메시지와 실행 기록. 아래에 「못 알아들은 말」(최근 7일, 많이 나온 순). 대시보드에는 최근 7일 대화를 결과별로 센 숫자 |

## 읽기 쉬움 기준

`globals.css` 맨 위에 적어 둔 기준을 지킵니다: 본문 14px · 줄 간격 1.6 · 회색 보조 글자도 배경 대비 5.4:1 이상(상태 표시 글자는 5:1 이상) · 누르는 곳 높이 36px · 가장 작은 글자 12px.
색은 모두 `:root` 토큰이고, 어두운 모드는 기기 설정을 따르되 오른쪽 위 단추로 바꿀 수 있습니다.

## 화면에 쓰는 말

저장되는 값은 그대로 두고 보이는 말만 바꿉니다(`lib/labels.ts`).

| 화면 | 코드 · 서버 |
|---|---|
| 시나리오 | flow · graph |
| 변수 | `contexts` |
| API 도구 | `PARTS`(route `parts`) |
| 기본 흐름 · 「못 알아들었을 때」 | kind `시작` · `폴백` · `상담사` |
| 시나리오 · 모듈 | kind `일반` · `모듈` |

## 화면 상태를 다루는 방식

`src/lib/store.ts` 의 객체를 이벤트에서 직접 고치고 `emit()` 으로 다시 그립니다(`useSyncExternalStore`).
그래프 편집은 `actions.ts` 의 `mutate(fn)` 로 감싸 되돌리기 지점과 「저장 안 됨」 판정을 함께 처리합니다.
이 방식 때문에 ESLint 의 `react-hooks/immutability` 는 꺼 두었습니다(이유는 `eslint.config.mjs` 주석).

## 명령

```bash
docker compose exec admin npm run typecheck   # TS 7
docker compose exec admin npm run lint
docker compose exec admin npm test            # 화면 없이 돌릴 수 있는 로직의 테스트(색 대비 검사 · 조사 · 검색 시험 표시 · 편집기 규칙) — 화면 동작(E2E)은 보지 않는다
docker compose exec admin npx next build
```

TypeScript 7 은 아직 프로그래밍 API 가 없어, ESLint 와 Next 빌드가 불러가는 `typescript` 이름에는 TS 6 호환 패키지를 연결했습니다(`package.json`). `tsc` 는 7.0 입니다.

## 지금 상태

시안 v2(`public/prototype-v2.html`)에서 옮긴 것: 틀(상단 메뉴 · 왼쪽 메뉴 · 페이지 머리), 글자 · 색 기준, 용어, 스킨 · 인트로, 인텐트(예시 문장 · 학습 · 되묻기 구간), 엔터티, 모듈.
아직 안 옮긴 것: 통계, 대화 로그, 학습 추천, 사용자 · 권한 — 대화를 서버에 저장하는 일이 먼저 필요합니다(`botstudio-docker/docs/설계_프로젝트_분리.md` 의 4~5단계).
대화 엔진과 추론(`src/lib/engine.ts` · `nlu.ts` 등)은 `botstudio-runtime/src/engine` 에 같은 사본이 있습니다. 편집기의 테스트 탭이 아직 브라우저에서 초안을 실행하기 때문입니다. 테스트 탭이 실행 서비스의 미리보기 세션을 부르게 되면(설계 문서의 R4) 이 사본을 지웁니다. 그때까지는 두 곳을 같이 고칩니다.
