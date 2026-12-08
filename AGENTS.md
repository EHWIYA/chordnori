# Chordnori — AI 작업 규칙

- 한국어로 짧게 결과 보고. 시작 전 `docs/`와 현재 작업 파일만 확인한다.
- TypeScript 모노레포(pnpm + Turborepo). 앱별 UI, 순수 도메인 엔진, 플랫폼 IO 어댑터를 분리한다.
- `packages/{music,quiz,review}-engine`은 DOM·React Native·DB·네트워크에 의존하지 않는 순수 TS.
- 의존성 버전은 정확한 버전으로 고정하고 `pnpm-lock.yaml`을 커밋한다. 새 의존성은 이유·라이선스·호환성을 기록한다.
- 모바일 네이티브 모듈은 Expo SDK 지정 버전(`npx expo install --check`)을 따른다.
- schema/API 계약 우선. 배포본은 불변, 정답은 서버에서 채점, 사용자 범위와 멱등성 검증. 비밀값 로깅 금지.
- 화성학 공식·음이름·전위·5도권·복습 계산은 테스트 먼저. 추정 결과를 실측으로 표시하지 않는다.
- 작업 완료 시 `pnpm check`(lint·typecheck·test·build) 실행, 실패·미검증 항목 기록.
- 공개 저장소: 코드와 가짜 데이터만 올린다. 실제 계정·이메일·키·개인 데이터 금지.
