#!/bin/sh
# Copies truck records from the old Supabase project every 30 s while SYNC_MODE=merge.
apk add --no-cache curl postgresql17-client >/dev/null 2>&1
echo "sync started, mode=$SYNC_MODE"
while true; do
  if [ "$SYNC_MODE" = "merge" ]; then
    if curl -sSf "$SRC_URL/rest/v1/truck_operations?select=*" -H "apikey: $SRC_KEY" -H "Authorization: Bearer $SRC_KEY" -o /tmp/rows.json; then
      n=$(echo "select sync.merge_rows(:'rows'::json);" | psql "$DB_URL" -tA -v ON_ERROR_STOP=1 -v rows="$(cat /tmp/rows.json)" 2>&1)
      t=$(psql "$DB_URL" -tA -c "select count(*) from public.truck_operations" 2>&1)
      echo "$(date -u +%FT%TZ) source rows checked: $n, rows here: $t"
    else
      echo "$(date -u +%FT%TZ) could not read source"
    fi
  fi
  sleep 30
done
