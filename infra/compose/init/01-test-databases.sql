-- 처음 볼륨을 만들 때만 실행된다. 통합 테스트·e2e 전용 DB (pnpm db:up 기준).
-- 이미 만든 볼륨이면: docker exec chordnori-dev-postgres-1 psql -U chordnori -c 'CREATE DATABASE chordnori_test'
CREATE DATABASE chordnori_test;
CREATE DATABASE chordnori_e2e;
