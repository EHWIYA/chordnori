#!/usr/bin/env bash
# Chordnori DB 백업 (명세 6장). 운영 DB(Neon)를 NAS 디스크에 pg_dump custom 형식으로 받는다.
#
# 사용: BACKUP_DATABASE_URL=<direct 접속 주소> infra/backup/backup.sh
#   - 주소는 환경변수로만 받는다 (명령줄·로그에 남기지 않는다). 운영은 Neon의 DATABASE_URL_UNPOOLED.
#   - 결과: $BACKUP_DIR/chordnori-<UTC시각>.dump + .sha256 + .json(크기·서버 버전·시각)
#   - 보관: KEEP_DAYS일(기본 14)보다 오래된 백업은 지운다. 마지막 1개는 항상 남긴다.
# 의존: docker (postgres 클라이언트 버전을 서버 18과 맞추려고 이미지를 쓴다)
set -euo pipefail
umask 077

: "${BACKUP_DATABASE_URL:?BACKUP_DATABASE_URL이 필요합니다}"
BACKUP_DIR=${BACKUP_DIR:-/DATA/backups/chordnori}
KEEP_DAYS=${KEEP_DAYS:-14}
PG_IMAGE=${PG_IMAGE:-postgres:18.7-alpine}
LOCK=${BACKUP_LOCK:-$BACKUP_DIR/.lock}

mkdir -p "$BACKUP_DIR"
exec 9>"$LOCK"
flock -n 9 || { echo "다른 백업이 실행 중입니다" >&2; exit 75; }

stamp=$(date -u +%Y%m%dT%H%M%SZ)
base="$BACKUP_DIR/chordnori-$stamp"
tmp="$base.dump.partial"
trap 'rm -f "$tmp"' EXIT

# 주소는 -e로 이름만 넘겨 호스트 명령줄에 값이 보이지 않게 한다
pg() {
  docker run --rm -i --network host -e BACKUP_DATABASE_URL "$PG_IMAGE" sh -c "$1"
}

server=$(pg 'psql "$BACKUP_DATABASE_URL" -XAtc "SHOW server_version"')
pg 'pg_dump --format=custom --compress=6 --no-owner --no-privileges --dbname="$BACKUP_DATABASE_URL"' >"$tmp"
[ -s "$tmp" ] || { echo "백업 파일이 비었습니다" >&2; exit 1; }
# custom 형식 목차를 읽을 수 있는지 확인 (깨진 파일 방지)
tables=$(docker run --rm -i "$PG_IMAGE" pg_restore --list <"$tmp" | grep -c ' TABLE DATA ' || true)

mv "$tmp" "$base.dump"
trap - EXIT
(cd "$BACKUP_DIR" && sha256sum "$(basename "$base.dump")" >"$base.dump.sha256")
size=$(stat -c %s "$base.dump")
printf '{"file":"%s","createdAt":"%s","serverVersion":"%s","bytes":%s,"tableData":%s,"image":"%s"}\n' \
  "$(basename "$base.dump")" "$stamp" "$server" "$size" "$tables" "$PG_IMAGE" >"$base.json"

# 보관 기간이 지난 백업 정리 (가장 최근 것은 남긴다)
latest=$(ls -1t "$BACKUP_DIR"/chordnori-*.dump | head -1)
find "$BACKUP_DIR" -maxdepth 1 -name 'chordnori-*.dump' -mtime +"$KEEP_DAYS" ! -path "$latest" -print0 |
  while IFS= read -r -d '' old; do rm -f "$old" "$old.sha256" "${old%.dump}.json"; done

echo "백업 완료: $(basename "$base.dump") (${size} bytes, 표 ${tables}개, 서버 ${server})"
