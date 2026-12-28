#!/bin/sh
# Nightly database dump on the server, kept for 30 days in the backups volume.
while true; do
  f=/backups/dadri_$(date +%F).sql.gz
  pg_dump "$DB_URL" | gzip > "$f.tmp" && mv "$f.tmp" "$f" && echo "$(date) saved $f"
  find /backups -name 'dadri_*.sql.gz' -mtime +30 -delete
  sleep 86400
done
