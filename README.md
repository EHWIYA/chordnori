# Chordnori

코드·화성학을 짧은 숏츠와 퀴즈로 배우는 학습 서비스입니다.

## 상태

3단계(웹 Learn·게스트 저장소) 진행 중. 로그인 없이 숏츠·실습·퀴즈·복습을 브라우저에서 쓸 수 있습니다.

- 1단계 결과: [docs/qa/1단계-엔진.md](docs/qa/1단계-엔진.md)
- 2단계 결과: [docs/qa/2단계-콘텐츠엔진.md](docs/qa/2단계-콘텐츠엔진.md)
- 3단계 결과: [docs/qa/3단계-웹Learn.md](docs/qa/3단계-웹Learn.md)

## 구조

```
apps/
  web/      Learn 웹 (React + Vite PWA)
  studio/   콘텐츠 편집 (React + Vite)
  mobile/   Learn 앱 (Expo / React Native)
  api/      서버 (NestJS + Prisma + PostgreSQL)
packages/
  content-schema  music-engine  quiz-engine  review-engine  content-engine
  visual-engine   audio-engine  design-tokens  api-client
contents/  infra/  docs/  tests/
```

## 개발 환경

- Node.js 26.14.0 (`.nvmrc`), pnpm 12.26.0

```bash
nvm use
pnpm install
pnpm check      # lint · typecheck · test · build
pnpm e2e        # 웹 Learn e2e (pnpm check로 빌드한 뒤, 처음 한 번 pnpm exec playwright install chromium-headless-shell)
```

호환성 확인 결과: [docs/qa/0단계-호환성.md](docs/qa/0단계-호환성.md)

## 배포

GitHub Actions(검사) + Vercel(web·studio·api) + Neon(PostgreSQL 18).
자세한 결정: [docs/adr/0001-클라우드-배포-구성.md](docs/adr/0001-클라우드-배포-구성.md)
