#!/usr/bin/env bash
# Backup of the whole site (T7.11): the MySQL database and the uploaded files, in one archive.
# Runs on the server, next to docker-compose.yml; every night from root's crontab (docs/deploy.md):
#   30 2 * * * /opt/school-management/scripts/backup.sh >> /var/log/school-backup.log 2>&1
# Settings (optional) in .env:
#   BACKUP_DIR="/opt/backups"   BACKUP_KEEP_DAYS="14"
#   BACKUP_S3_ENDPOINT / BACKUP_S3_REGION / BACKUP_S3_BUCKET / BACKUP_S3_ACCESS_KEY_ID /
#   BACKUP_S3_SECRET_ACCESS_KEY / BACKUP_S3_FORCE_PATH_STYLE   a copy off this server (e.g. R2)
#   BACKUP_PASSPHRASE   the off-server copy is encrypted with it (keep it with SECRET_BOX_KEY)
#   BACKUP_PING_URL     opened after a good backup (e.g. healthchecks.io: it emails you when
#                       the ping stops coming)
# .env itself is NOT in the backup (secrets): keep its SECRET_BOX_KEY somewhere safe.
set -euo pipefail
cd "$(dirname "$0")/.."

# a setting from .env without quotes; empty when it isn't there
env_value() { { grep -E "^$1=" .env 2>/dev/null || true; } | tail -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
BACKUP_DIR="$(env_value BACKUP_DIR)"; BACKUP_DIR="${BACKUP_DIR:-/opt/backups}"
KEEP_DAYS="$(env_value BACKUP_KEEP_DAYS)"; KEEP_DAYS="${KEEP_DAYS:-14}"
PASSPHRASE="$(env_value BACKUP_PASSPHRASE)"
PING_URL="$(env_value BACKUP_PING_URL)"

stamp="$(date +%Y%m%d-%H%M)"
name="school-backup-$stamp"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
echo "$(date '+%F %T') backup $name"

# 1. the database: one consistent snapshot without stopping the site (InnoDB)
docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysqldump -u root \
  --single-transaction --quick --routines --triggers --events --no-tablespaces \
  --default-character-set=utf8mb4 --databases "$MYSQL_DATABASE"' | gzip -6 > "$work/db.sql.gz"
# a dump that stopped half way has no "Dump completed" line at the end
gunzip -c "$work/db.sql.gz" | tail -1 | grep -q "Dump completed" || { echo "✗ the database dump is incomplete"; exit 1; }

# 2. uploaded files (logos, photos, signatures, notice PDFs); empty when STORAGE_DRIVER=s3
docker compose exec -T app tar -C /app/storage -czf - . > "$work/storage.tar.gz"

# 3. what this is, for the restore
{
  echo "made:      $(date -Iseconds)"
  echo "server:    $(hostname)"
  echo "code:      $(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
  echo "migration: $(ls prisma/migrations | grep -v lock | sort | tail -1)"
  echo "storage:   $(env_value STORAGE_DRIVER)"
} > "$work/info.txt"
(cd "$work" && sha256sum db.sql.gz storage.tar.gz info.txt > SHA256SUMS)

tar -C "$work" -cf "$BACKUP_DIR/$name.tar" db.sql.gz storage.tar.gz info.txt SHA256SUMS
chmod 600 "$BACKUP_DIR/$name.tar"
echo "  ✓ $BACKUP_DIR/$name.tar ($(du -h "$BACKUP_DIR/$name.tar" | cut -f1))"

# 4. a copy off this server (a backup only on the same disk is not a backup)
if [ -n "$(env_value BACKUP_S3_BUCKET)" ]; then
  file="$BACKUP_DIR/$name.tar"
  if [ -n "$PASSPHRASE" ]; then
    BACKUP_PASSPHRASE_VALUE="$PASSPHRASE" openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt \
      -pass env:BACKUP_PASSPHRASE_VALUE -in "$file" -out "$work/$name.tar.enc"
    file="$work/$name.tar.enc"
  else
    echo "  ! BACKUP_PASSPHRASE is empty: the off-server copy is NOT encrypted"
  fi
  # the checked-out scripts/ and src/ go in too: the image may be older than a `git pull`
  docker compose run --rm --no-deps -T -v "$(dirname "$file"):/upload:ro" \
    -v "$PWD/scripts:/app/scripts:ro" -v "$PWD/src:/app/src:ro" migrate \
    node --import tsx scripts/backup-upload.ts "/upload/$(basename "$file")"
fi

# 5. keep the last KEEP_DAYS days here
find "$BACKUP_DIR" -maxdepth 1 -name 'school-backup-*.tar' -mtime +"$KEEP_DAYS" -print -delete | sed 's/^/  removed old /'

[ -n "$PING_URL" ] && curl -fsS -m 20 --retry 3 "$PING_URL" > /dev/null && echo "  ✓ ping"
echo "$(date '+%F %T') done"
