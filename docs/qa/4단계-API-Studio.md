# 4단계 Studio·API·인증·운영 학습 트랜잭션 결과

확인일: 2026-12-16 · 환경: 교회 서브 PC(Windows, Node.js 26.14.0, pnpm 12.26.0, Docker PostgreSQL 18.7), NAS(Node.js 26.14.0) · 범위: 상세개발명세 10장 4단계 (최소 Studio, API/PostgreSQL 인증·배포·학습 트랜잭션, 운영 API 통합 E2E)

## 요약

| 항목               | 결과                                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------------------- |
| DB 스키마          | 명세 6장 13개 테이블 + 값 범위 검사 + 배포본·문제 불변 트리거 (`apps/api/prisma/migrations`)                        |
| API                | 명세 7장 경로 전부 + `GET /lessons/:id`·`POST /guest/grade`·`GET /attempts`·`GET /me`·`GET /admin/lessons/:id` 추가 |
| API 통합 테스트    | 36개 통과 (실제 PostgreSQL 18.7, HTTP 호출). 단위 9개 포함                                                          |
| `api-client`       | 12개 통과. OpenAPI 경로와 `ROUTES`가 같은지 통합 테스트가 확인                                                      |
| Studio             | 8개 통과 (편집 상태 규칙). 로그인 → 생성 → 수정 → 4개 검수 → 배포 → 이력                                            |
| 웹 Learn           | 콘텐츠를 API에서 받음. 게스트는 서버 채점 + 브라우저 저장, 회원은 서버 저장                                         |
| Playwright e2e     | 14개 통과 (게스트·회원 각 데스크톱·모바일, Studio 배포 → Learn 조회, 비관리자 차단)                                 |
| impeccable 탐지기  | 0건 (`apps/studio/src`, 바뀐 웹 화면)                                                                               |
| 전체 검사          | `pnpm check` 51개 작업 통과 (DB 통합 테스트 포함)                                                                   |
| Argon2id 해시 시간 | NAS 32~43 ms (m=19 MiB, t=2, p=1, 5회)                                                                              |

## 명세 9장 확인 항목

| 항목                                   | 확인한 곳                                                                       |
| -------------------------------------- | ------------------------------------------------------------------------------- |
| admin draft → review → publish → Learn | e2e `studio-publish`, 통합 `관리자 초안 → 검수 → 배포`                          |
| 미검수 배포 거부                       | 통합: 검수 없음·하나 빠짐 → 409 `REVIEW_INCOMPLETE`                             |
| 비관리자                               | 통합: 토큰 없음 401, 학습자 403 · e2e: 학습자 Studio 로그인 → "권한이 없습니다" |
| 중복 제출                              | 통합: 같은 시도 재전송은 처음 결과, 다른 답 409, 동시 6회 → 기록 1개            |
| 실패 rollback                          | 통합: 공식과 다른 음표 배포 → 400, 버전·포인터 그대로                           |
| 이전 버전                              | 통합: v2 배포 뒤 v1 payload 그대로 조회                                         |
| 개인 데이터 격리                       | 통합: 다른 사용자의 진도·복습·시도 조회 0건, 같은 clientAttemptId도 사용자별    |
| 정답 은닉                              | 통합: 공개 payload·문제에 정답·해설 없음. 게스트 채점도 서버                    |
| refresh 회전·탈취 대응                 | 통합: 회전 후 옛 토큰 재사용 → 401 + 그 사용자 세션 전부 폐기                   |
| CSRF                                   | 통합: 쿠키 refresh에 `x-chordnori-csrf` 없으면 403                              |

## 구조

| 위치                                     | 내용                                                                                   |
| ---------------------------------------- | -------------------------------------------------------------------------------------- |
| `apps/api/src/auth/`                     | 가입·로그인·refresh 회전·로그아웃, access JWT, 사용자·관리자 가드                      |
| `apps/api/src/content/`                  | 공개 콘텐츠, 게스트 채점, 배포 트랜잭션(`publish.ts`), 저장소 JSON 반영(`importer.ts`) |
| `apps/api/src/learning/`                 | 채점 트랜잭션, 진도, 복습, 최근 시도, 내 정보                                          |
| `apps/api/src/admin/`                    | 초안 생성·저장·재생성·검수·배포·이력                                                   |
| `apps/api/src/common/`                   | 오류 형식, 요청 ID, 입력 검사(zod), 요청 제한, canonical JSON, 재시도                  |
| `apps/api/src/seed.ts`·`create-admin.ts` | 강의 반영 CLI, 관리자 지정 CLI (비밀번호 숨김 입력)                                    |
| `packages/api-client`                    | DTO·`ApiClient` (웹 쿠키 / 모바일 본문 refresh, 401 때 한 번 refresh 후 재시도)        |
| `apps/studio/src/`                       | 관리자 화면, 편집 상태 규칙(`editor.ts`)                                               |
| `apps/web/src/learn/queries.ts`          | 게스트·회원 학습 기록 조회·저장을 한 곳에서 나눔                                       |
| `tests/e2e/`                             | `global-setup`(DB 초기화·샘플·가짜 관리자), 게스트·회원·Studio 흐름                    |

API 계약 전체: [docs/api/README.md](../api/README.md)

## 정한 것

| 항목                  | 결정                                                                           | 이유                                                              |
| --------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| 공개 강의 경로 ID     | 콘텐츠 ID(slug, 예 `c-major`). 진도는 버전 UUID                                | 강의 JSON의 `id`가 공개 식별자. 진도는 버전별(L10)                |
| 개념                  | 강의 1개 = 개념 1개 (`concepts.slug = 강의 ID`)                                | 3단계와 같은 규칙. 복습은 개념 단위                               |
| 웹 콘텐츠 출처        | 게스트도 API의 배포본을 본다                                                   | L02 배포본만 표시, Studio 배포가 바로 보임                        |
| 게스트 채점           | `POST /guest/grade` (저장 안 함), 기록은 브라우저                              | 정답을 클라이언트에 두지 않는다 (AGENTS.md 정답은 서버 채점)      |
| 완료 기준             | 그 버전의 모든 문제를 한 번 이상 맞힘                                          | 6단계 문제 여러 개 계약을 미리 받는다                             |
| 로그아웃 권한         | refresh 토큰을 가진 쪽이면 됨 (access 불필요)                                  | access가 만료돼도 로그아웃할 수 있게                              |
| 로그인 표시 쿠키      | `cn_session=1` (비밀 아님)                                                     | 게스트가 시작할 때 401 요청을 보내지 않게                         |
| 요청 제한             | 인스턴스 메모리 고정 창 (가입·로그인 10/분, 게스트 채점 120/분, IP 기준)       | 새 의존성·외부 저장소 없이. 서버리스 인스턴스마다 따로 센다(한계) |
| `media_assets` 테이블 | 만들지 않음                                                                    | MVP에 미디어 파일이 없다. MP4·TTS 단계에서 추가                   |
| 시드 강의의 검수 기록 | 가져오기 계정(`content-seed@chordnori.invalid`, 로그인 불가)이 4개 검수를 남김 | 저장소 JSON의 사람 검수 여부는 docs/qa 문서가 기준                |
| 게스트 기록 이관      | 하지 않음. 로그인해도 브라우저 기록은 그대로                                   | 명세 8장: 충돌 정책·이관은 별도 승인 전 구현 금지                 |
| e2e API 포트          | 4310                                                                           | Windows가 3868~3967을 예약해 3901에서 EACCES                      |

## 추가 의존성

없음. `@nestjs/jwt`·`argon2`·`zod`·`pg`는 0단계에서 고정한 버전을 처음 썼다. 워크스페이스 의존만 추가했다(api → content-engine·quiz-engine·review-engine·api-client, web·studio → api-client).

## 배포 전 필요한 것 (main 병합 뒤)

1. Vercel `chordnori-api` Production 환경변수 `JWT_SECRET`(32자 이상, 무작위) 추가 — 없으면 운영 api가 시작하지 않는다.
2. 병합하면 api 빌드가 `prisma migrate deploy`로 Neon에 테이블을 만든다.
3. 운영 DB에 샘플 강의 넣기: `pnpm --filter @chordnori/api seed` (운영 접속 정보로 한 번).
4. 운영 관리자 지정: `pnpm --filter @chordnori/api admin:create <이메일>` — 비밀번호는 사용자가 직접 입력.

## 남은 것·미확인

- ⬜ **운영 배포 확인**: `argon2`가 Vercel 함수에서 도는지, rewrite를 거친 요청의 클라이언트 IP. 병합·배포 뒤 확인.
- ⬜ **요청 제한 공유**: 인스턴스별 메모리라 여러 인스턴스에 걸친 상한은 아니다.
- ⬜ **Studio 배포 보호**: Vercel SSO 보호(`all`)는 유지. API 관리자 권한은 별도로 서버가 확인한다.
- 개인정보 처리(탈퇴·보관 기간)는 출시 전 필수 항목으로 남아 있다(명세 6장).
