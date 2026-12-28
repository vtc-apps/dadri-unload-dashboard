#!/bin/sh
# Runs once, on the first start with an empty database.
set -e
ADMIN_HASH=$(echo "$ADMIN_HASH_B64" | base64 -d)
psql -v ON_ERROR_STOP=1 -U postgres -d dadri \
  -v auth_pw="$AUTHENTICATOR_PASSWORD" -v jwt_secret="$JWT_SECRET" -v admin_hash="$ADMIN_HASH" \
  -f /docker-entrypoint-initdb.d/schema.sql.txt
