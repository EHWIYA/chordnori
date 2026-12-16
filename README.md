# Chordnori

코드·화성학을 짧은 숏츠와 퀴즈로 배우는 학습 서비스입니다.

## 상태

0~7단계 완료, 운영 반영됨 (2026-12-16, [web](https://chordnori-web.vercel.app)). 사람 검수·실기기 확인·관리자 계정 만들기가 남았습니다. 웹·모바일 Learn은 게스트(기기 저장)와 회원(서버 저장)을 모두 지원하고, 출시 콘텐츠 30강에서 강의마다 객관식·OX·구성음·최저음 문제 5개를 풉니다. Studio에서 검수한 강의를 배포하면 Learn에 바로 나타나고, 채점은 항상 서버가 합니다.

- 포트폴리오: [docs/portfolio/README.md](docs/portfolio/README.md)

- 1단계 결과: [docs/qa/1단계-엔진.md](docs/qa/1단계-엔진.md)
- 2단계 결과: [docs/qa/2단계-콘텐츠엔진.md](docs/qa/2단계-콘텐츠엔진.md)
- 3단계 결과: [docs/qa/3단계-웹Learn.md](docs/qa/3단계-웹Learn.md)
- 4단계 결과: [docs/qa/4단계-API-Studio.md](docs/qa/4단계-API-Studio.md) · API 계약: [docs/api/README.md](docs/api/README.md)
- 5단계 결과: [docs/qa/5단계-모바일.md](docs/qa/5단계-모바일.md)
- 6단계 결과: [docs/qa/6단계-콘텐츠-접근성.md](docs/qa/6단계-콘텐츠-접근성.md) · 문항표: [docs/qa/6단계-문항표.md](docs/qa/6단계-문항표.md)
- 7단계 결과: [docs/qa/7단계-측정-운영.md](docs/qa/7단계-측정-운영.md) · 백업·복구: [docs/ops/백업-복구.md](docs/ops/백업-복구.md) · 배포 절차: [docs/ops/배포.md](docs/ops/배포.md)

## 구조

```
apps/
  web/      Learn 웹 (React + Vite PWA)
  studio/   콘텐츠 편집 (React + Vite)
  mobile/   Learn 앱 (Expo / React Native)
  api/      서버 (NestJS + Prisma + PostgreSQL)
packages/
  content-schema  music-engine  quiz-engine  review-engine  content-engine
  visual-engine   audio-engine  design-tokens  api-client  guest-model
contents/  infra/  docs/  tests/  tools/ (측정·포트폴리오 캡처)
```

## 개발 환경

- Node.js 26.14.0 (`.nvmrc`), pnpm 12.26.0

```bash
nvm use
pnpm install
pnpm db:up      # 로컬 PostgreSQL 18.7 (127.0.0.1:55432, 테스트용 DB chordnori_test·chordnori_e2e 포함)
pnpm check      # lint · typecheck · test · build (TEST_DATABASE_URL이 있으면 API 통합 테스트도)
pnpm e2e        # Learn·Studio e2e: api·web·studio를 띄우고 chordnori_e2e DB를 초기화해 확인
                # (pnpm check로 빌드한 뒤, 처음 한 번 pnpm exec playwright install chromium-headless-shell)
```

호환성 확인 결과: [docs/qa/0단계-호환성.md](docs/qa/0단계-호환성.md)

## 배포

GitHub Actions(검사) + Vercel(web·studio·api) + Neon(PostgreSQL 18).
자세한 결정: [docs/adr/0001-클라우드-배포-구성.md](docs/adr/0001-클라우드-배포-구성.md)
