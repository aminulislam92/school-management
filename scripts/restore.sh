#!/usr/bin/env bash
# Restore from a backup made by scripts/backup.sh (T7.11). Runs on the server, next to
# docker-compose.yml.
#   scripts/restore.sh --check <backup>   SAFE: loads the database into a throwaway MySQL and
#                                         counts the rows; the site is not touched (T7.6)
#   scripts/restore.sh <backup>           REPLACES the site's database and uploaded files
#   scripts/restore.sh --no-jobs <backup> the same, but the scheduler (cron) stays stopped: no SMS,
#                                         reminders or other jobs until `docker compose up -d cron`
#                                         (moving to a new server, or practising it: docs/hosting-migration.md)
# <backup> is a .tar from /opt/backups, or a .tar.enc copy from the bucket (asks for the
# BACKUP_PASSPHRASE, or takes it from .env). Before replacing anything a fresh backup of the
# current state is made, so a wrong restore can be undone.
set -euo pipefail
cd "$(dirname "$0")/.."

check=0
no_jobs=0
while [ $# -gt 0 ]; do
  case "$1" in
    --check) check=1; shift ;;
    --no-jobs) no_jobs=1; shift ;;
    *) break ;;
  esac
done
src="${1:-}"
[ -f "$src" ] || { echo "usage: scripts/restore.sh [--check] [--no-jobs] <backup.tar | backup.tar.enc>"; exit 1; }
src="$(realpath "$src")"

# a setting from .env without quotes; empty when it isn't there
env_value() { { grep -E "^$1=" .env 2>/dev/null || true; } | tail -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
work="$(mktemp -d)"
trap 'rm -rf "$work"; docker rm -f school-restore-check >/dev/null 2>&1 || true' EXIT

# 1. open it
tarfile="$src"
if [[ "$src" == *.enc ]]; then
  pass="$(env_value BACKUP_PASSPHRASE)"
  if [ -z "$pass" ]; then read -rsp "BACKUP_PASSPHRASE: " pass; echo; fi
  BACKUP_PASSPHRASE_VALUE="$pass" openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
    -pass env:BACKUP_PASSPHRASE_VALUE -in "$src" -out "$work/backup.tar" || { echo "✗ wrong passphrase or a broken file"; exit 1; }
  tarfile="$work/backup.tar"
fi
tar -C "$work" -xf "$tarfile"
(cd "$work" && sha256sum -c --quiet SHA256SUMS) || { echo "✗ the backup is damaged (checksums)"; exit 1; }
echo "Backup:"; sed 's/^/  /' "$work/info.txt"

count_sql="SELECT 'schools', COUNT(*) FROM School UNION ALL SELECT 'users', COUNT(*) FROM User
  UNION ALL SELECT 'students', COUNT(*) FROM Student UNION ALL SELECT 'payments', COUNT(*) FROM Payment
  UNION ALL SELECT 'results', COUNT(*) FROM Result UNION ALL SELECT 'migrations', COUNT(*) FROM _prisma_migrations;"

# 2a. --check: a throwaway MySQL, never the site's
if [ "$check" = 1 ]; then
  echo "Loading the database into a throwaway MySQL (a minute or two)..."
  docker run -d --name school-restore-check -e MYSQL_ROOT_PASSWORD=check -e MYSQL_ROOT_HOST=localhost mysql:8.4 \
    --character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci >/dev/null
  # MySQL's first start runs a temporary server first (port 0); wait for the real one
  for _ in $(seq 1 90); do [ "$(docker logs school-restore-check 2>&1 | grep -c 'ready for connections.*port: 3306' || true)" -gt 0 ] && break; sleep 2; done
  gunzip -c "$work/db.sql.gz" | docker exec -i -e MYSQL_PWD=check school-restore-check mysql -uroot
  db="$( (gunzip -c "$work/db.sql.gz" | grep -m1 -oP '^CREATE DATABASE[^`]*`\K[^`]+') 2>/dev/null || true)"
  echo "Rows in the backup ($db):"
  docker exec -e MYSQL_PWD=check school-restore-check mysql -uroot -N "$db" -e "$count_sql" | sed 's/^/  /'
  echo "Files: $(tar -tzf "$work/storage.tar.gz" | grep -vc '/$') in storage.tar.gz"
  echo "✓ the backup can be restored (nothing on the site was changed)"
  exit 0
fi

# 2b. the real restore
echo
echo "This REPLACES the site's database and uploaded files with the backup above."
read -rp 'Type RESTORE to go on: ' answer
[ "$answer" = "RESTORE" ] || { echo "Nothing changed."; exit 1; }

echo "Backing up the current state first..."
scripts/backup.sh

docker compose stop app cron
docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -u root -e "DROP DATABASE IF EXISTS \`$MYSQL_DATABASE\`; CREATE DATABASE \`$MYSQL_DATABASE\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"'
# the dump was made from a database of this name: load it into the site's database
gunzip -c "$work/db.sql.gz" | sed -E '/^(CREATE DATABASE|USE) /d' \
  | docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -u root "$MYSQL_DATABASE"'
echo "  ✓ database"

docker compose run --rm --no-deps -T --entrypoint sh app -c 'find /app/storage -mindepth 1 -delete && tar -xzf - -C /app/storage' < "$work/storage.tar.gz"
echo "  ✓ files"

# migrate runs again first: a backup from older code gets the newer migrations
if [ "$no_jobs" = 1 ]; then
  docker compose up -d --scale cron=0
  echo "  ! the scheduler is stopped (--no-jobs): start it with  docker compose up -d cron"
else
  docker compose up -d
fi
echo "✓ restored. Rows now:"
docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -u root -N "$MYSQL_DATABASE"' <<<"$count_sql" | sed 's/^/  /'
