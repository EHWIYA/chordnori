#!/usr/bin/env bash
# 복구 훈련 (명세 6장): 백업 파일을 빈 임시 PostgreSQL 18에 복구하고 쓸 수 있는지 점검한다.
# 운영 DB는 건드리지 않는다. 임시 DB는 메모리(tmpfs)에 만들고 끝나면 지운다.
#
# 사용: infra/backup/restore-drill.sh [백업 파일]   (생략하면 $BACKUP_DIR의 최신 백업)
# 점검: sha256 일치 → pg_restore 오류 0 → apps/api/dist/verify-restore.js
#       (표 13개 행 수, 배포본 checksum 재계산, 최신 포인터, 버전별 문제, 불변 트리거)
# 결과: 걸린 시간(RTO 실측)과 점검 JSON을 $BACKUP_DIR/drill-<시각>.json에 남긴다.
# 의존: docker, Node.js(저장소 .nvmrc), apps/api 빌드 결과
set -euo pipefail
umask 077

REPO=$(cd "$(dirname "$0")/../.." && pwd)
BACKUP_DIR=${BACKUP_DIR:-/DATA/backups/chordnori}
PG_IMAGE=${PG_IMAGE:-postgres:18.7-alpine}
file=${1:-$(ls -1t "$BACKUP_DIR"/chordnori-*.dump 2>/dev/null | head -1)}
[ -n "$file" ] && [ -f "$file" ] || { echo "백업 파일이 없습니다" >&2; exit 1; }
[ -f "$REPO/apps/api/dist/verify-restore.js" ] || {
  echo "apps/api를 먼저 빌드하세요: pnpm turbo run build --filter=@chordnori/api" >&2
  exit 1
}

start=$(date +%s)
if [ -f "$file.sha256" ]; then
  (cd "$(dirname "$file")" && sha256sum --quiet -c "$(basename "$file").sha256")
fi

name="chordnori-drill-$$"
pass=$(head -c 18 /dev/urandom | base64 | tr -dc 'A-Za-z0-9')
port=$((40000 + RANDOM % 20000))
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker run -d --name "$name" --tmpfs /var/lib/postgresql:rw -p "127.0.0.1:$port:5432" \
  -e POSTGRES_PASSWORD="$pass" -e POSTGRES_DB=drill "$PG_IMAGE" >/dev/null
for _ in $(seq 1 60); do
  docker exec "$name" pg_isready -U postgres -d drill >/dev/null 2>&1 && break
  sleep 1
done
# 서버가 준비된 뒤 한 번 더 기다린다 (초기화 중 재시작)
sleep 2
docker exec "$name" pg_isready -U postgres -d drill >/dev/null

docker exec -i "$name" pg_restore --no-owner --no-privileges --exit-on-error -U postgres -d drill <"$file"
restored=$(date +%s)

url="postgresql://postgres:$pass@127.0.0.1:$port/drill"
report=$(cd "$REPO/apps/api" && DATABASE_URL="$url" DATABASE_URL_UNPOOLED="$url" node dist/verify-restore.js) || {
  echo "$report"
  echo "복구 점검 실패" >&2
  exit 1
}
end=$(date +%s)

stamp=$(date -u +%Y%m%dT%H%M%SZ)
out="$BACKUP_DIR/drill-$stamp.json"
printf '{"backup":"%s","restoreSeconds":%s,"totalSeconds":%s,"report":%s}\n' \
  "$(basename "$file")" "$((restored - start))" "$((end - start))" "$report" >"$out"
echo "복구 훈련 통과: $(basename "$file") → 복구 $((restored - start))초, 점검 포함 $((end - start))초 ($out)"
