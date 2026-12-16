# Chordnori API v1

기준: 상세개발명세 v1.0 7장. 서버 코드 `apps/api`, 클라이언트 `packages/api-client`.
OpenAPI 문서는 실행 중인 서버의 `/docs`(화면)·`/docs-json`(JSON)에 있다. 통합 테스트가 OpenAPI 경로와 `api-client`의 `ROUTES`가 같은지 확인한다.

## 공통

- 접두사 `/api/v1` (`/health`만 예외). JSON, UUID, 시각은 ISO 8601 UTC.
- 오류: `{ code, message, requestId, fieldErrors? }`. 응답 헤더 `X-Request-Id`와 `requestId`가 같다. 500은 내용을 숨긴다.

| 상태 | code                                                                                                  | 경우                                    |
| ---- | ----------------------------------------------------------------------------------------------------- | --------------------------------------- |
| 400  | `BAD_REQUEST`, `VALIDATION_FAILED`                                                                    | 잘못된 JSON·입력 (`fieldErrors`에 위치) |
| 401  | `UNAUTHORIZED`                                                                                        | 로그인 필요, 토큰 만료·위조             |
| 403  | `FORBIDDEN`                                                                                           | 관리자 아님, CSRF 헤더 없음             |
| 404  | `NOT_FOUND`                                                                                           | 없음 또는 남의 리소스                   |
| 409  | `EMAIL_TAKEN`, `ATTEMPT_CONFLICT`, `REVISION_CONFLICT`, `REVIEW_INCOMPLETE`, `NO_CHANGES`, `CONFLICT` | 충돌                                    |
| 429  | `RATE_LIMITED`                                                                                        | 요청 제한 (`Retry-After`)               |

## 경로

| Method/Path                                  | 권한   | 요점                                                                    |
| -------------------------------------------- | ------ | ----------------------------------------------------------------------- |
| POST /auth/register                          | public | `{email, password(8~128)}` → 201 `{user, accessToken, accessExpiresAt}` |
| POST /auth/login                             | public | 같은 응답. 틀린 비밀번호와 없는 계정은 같은 401                         |
| POST /auth/refresh                           | 세션   | refresh 회전 → 새 access·refresh                                        |
| POST /auth/logout                            | 세션   | 세션 폐기, 204                                                          |
| GET /chapters                                | public | 챕터 → 개념 → 최신 배포 강의 요약                                       |
| GET /lessons/:id                             | public | 최신 배포 메타데이터 (`conceptId`, `latestVersion`, `versionId`)        |
| GET /lessons/:id/versions/:version           | public | 공개 장면 payload (정답·해설 없음), 이전 버전도 조회                    |
| GET /lessons/:id/versions/:version/questions | public | `{id, type, prompt, options}` (정답 없음)                               |
| POST /guest/grade                            | public | `{questionId, answer}` → `{correct, explanation}`. 저장하지 않음        |
| POST /attempts                               | user   | `{clientAttemptId, questionId, answer}` → 채점 + 진도·복습              |
| GET /attempts?limit=                         | user   | 최근 시도 (1~50)                                                        |
| GET /progress                                | user   | 버전별 진도                                                             |
| PUT /progress/:versionId                     | user   | `{status: 'started'}`만. 완료는 채점으로만                              |
| GET /reviews?dueBefore=                      | user   | 그때까지 복습할 항목. 없으면 전체(끝난 항목 포함)                       |
| POST /reviews/:conceptId/attempts            | user   | 일반 채점과 같은 트랜잭션, 그 개념의 문제만                             |
| GET /me                                      | user   | 내 정보와 통계                                                          |
| GET /admin/lessons                           | admin  | 초안·검수·배포 목록                                                     |
| POST /admin/lessons                          | admin  | 입력(id·제목·챕터·근음·유형·시각화·방향) → 강의 + 규칙 생성 초안        |
| GET /admin/lessons/:id                       | admin  | 초안·리비전·검수·계약 검증 결과·배포 이력                               |
| PUT /admin/lessons/:id/draft                 | admin  | `{expectedRevision, draft}` → 리비전+1 (검수 무효)                      |
| POST /admin/lessons/:id/generate             | admin  | `{expectedRevision, input}` → 규칙으로 다시 생성                        |
| POST /admin/lessons/:id/review               | admin  | `{revision, checks: {theory, captions, answer, copyright}}`             |
| POST /admin/lessons/:id/publish              | admin  | `{expectedRevision}` → 201 `{version, versionId, checksum}`             |
| GET /admin/lessons/:id/versions              | admin  | 배포 이력·checksum·배포자                                               |

`answer`: `{type:'choice', index}` · `{type:'ox', value}` · `{type:'pitch-set', notes}` · `{type:'bass', note}`. OX 문제의 `options`는 서버가 `['맞다 (O)', '아니다 (X)']`로 준다.

강의 요약(`/chapters`·`/lessons/:id`)은 `{topic, visual, mark, desc, questionCount}`를 준다. 장면 payload는 강의 계약 `schemaVersion 2`이고, 스키마 1로 배포된 버전도 v2 모양으로 바꿔 준다 (6단계).

## 인증

- 비밀번호: Argon2id (m=19 MiB, t=2, p=1).
- access: HS256 JWT 15분 (`JWT_SECRET` 32자 이상, 운영 필수).
- refresh: 256비트 난수, DB에는 SHA-256만. 쓸 때마다 회전하고, 이미 회전된 토큰이 다시 오면 그 사용자 세션을 모두 끊는다. 30일.
- 웹: refresh는 `cn_refresh` 쿠키 (`HttpOnly; SameSite=Strict; Secure; Path=/api/v1/auth`). 쿠키를 쓰는 요청은 `x-chordnori-csrf: 1` 헤더가 있어야 한다. 비밀이 아닌 표시 쿠키 `cn_session=1`(Path=/)로 웹이 게스트일 때 refresh 요청을 건너뛴다. 웹·Studio는 Vercel rewrite로 API를 같은 출처 `/api`에서 부른다.
- 모바일: `x-chordnori-client: mobile`이면 refresh를 본문으로 주고받는다 (SecureStore 보관).
- 관리자: 토큰의 역할을 믿지 않고 요청마다 DB에서 다시 확인한다.
- 요청 제한: 로그인·가입 IP당 분당 10회, 게스트 채점 분당 120회. 서버리스 인스턴스마다 따로 센다.

## 트랜잭션

- 채점: 직렬화 트랜잭션. 시도 고유 저장(사용자+clientAttemptId) → 채점(quiz-engine) → 진도(그 버전의 모든 문제를 맞히면 완료, 되돌리지 않음) → 복습(review-engine, 예정 시각 전 정답은 단계 유지). 같은 요청은 처음 결과(`replayed: true`), 다른 요청은 409. 충돌하면 다시 시도한다.
- 배포: 강의 행 잠금(`FOR UPDATE`) → 리비전·4개 검수 확인 → content-engine 검증 → 새 버전·문제 저장 → 최신 포인터·개념 갱신 → 감사 기록. 실패하면 아무것도 남지 않는다.
- 배포본(`lesson_versions`)과 문제(`questions`)는 DB 트리거가 수정·삭제를 막는다.

## 운영 명령

| 명령                                                      | 하는 일                                          |
| --------------------------------------------------------- | ------------------------------------------------ |
| `pnpm --filter @chordnori/api exec prisma migrate deploy` | 마이그레이션 적용 (`DATABASE_URL_UNPOOLED` 우선) |
| `pnpm --filter @chordnori/api seed [폴더] [순서 파일]`    | 저장소 강의 JSON을 DB에 반영 (같으면 건너뜀)     |
| `pnpm --filter @chordnori/api admin:create <이메일>`      | 관리자 지정. 비밀번호는 화면에 보이지 않게 입력  |
