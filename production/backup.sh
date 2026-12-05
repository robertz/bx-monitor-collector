#!/usr/bin/env bash
# Dumps of the collector's database, run by docker-compose.yml's backup service
# (the mysql image, for its mysqldump). Each night at BACKUP_HOUR_UTC (default 8)
# a gzipped dump goes to /backups (the deployment folder's backups/) and those
# older than BACKUP_KEEP_DAYS (default 14) are removed. They are on the same
# disk as the database: copy them elsewhere to survive losing the host.
#
# `backup.sh now [label]` makes one dump and exits; deploy.sh does that before
# it replaces the collector.
set -euo pipefail
umask 077

hour=${BACKUP_HOUR_UTC:-8}
keep_days=${BACKUP_KEEP_DAYS:-14}
dir=/backups

log() {
	echo "[backup] $(date -u +%FT%TZ) $*"
}

backup() {
	local file="$dir/${MONITOR_DB_NAME}-$1.sql.gz"
	# --single-transaction: a consistent copy without locking the collector out (every table is InnoDB)
	MYSQL_PWD="$MONITOR_DB_PASSWORD" mysqldump \
		--host="$MONITOR_DB_HOST" --port="${MONITOR_DB_PORT:-3306}" --user="$MONITOR_DB_USER" \
		--single-transaction --quick --no-tablespaces --set-gtid-purged=OFF \
		--default-character-set=utf8mb4 \
		"$MONITOR_DB_NAME" | gzip -6 >"$file.partial"
	mv "$file.partial" "$file"
	log "dumped $MONITOR_DB_NAME: $(du -h "$file" | cut -f1) in $file"
	find "$dir" -name "${MONITOR_DB_NAME}-*.sql.gz" -mtime +"$keep_days" -print -delete | sed 's/^/[backup] removed /'
}

if [[ ${1:-} == now ]]; then
	backup "${2:-$(date -u +%Y%m%d-%H%M%S)}"
	exit 0
fi

log "nightly at $(printf %02d "$hour"):00 UTC, kept $keep_days days"
while true; do
	now=$(date -u +%s)
	next=$(date -u -d "today $hour:00" +%s)
	if ((next <= now)); then
		next=$(date -u -d "tomorrow $hour:00" +%s)
	fi
	sleep $((next - now))
	# a failed night is logged and tried again the next; the service keeps running
	backup "$(date -u +%F)" || log "FAILED: the dump didn't finish"
done
