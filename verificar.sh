#!/usr/bin/env bash
set -euo pipefail
container=${1:-$(docker ps -q --filter label=com.docker.compose.service=oracle)}
log=$(mktemp)
trap 'rm -f "$log"' EXIT
docker exec "$container" bash -c '
  cd /lab || exit 1
  for file in instalar consultas administracion pruebas; do
    printf "whenever sqlerror exit failure rollback\nconnect JON_LAB/%s@//localhost:1521/FREEPDB1\n@%s.sql\nexit\n" "$APP_USER_PASSWORD" "$file" | sqlplus -L -s /nolog || exit 1
  done
' | tee "$log"
if grep -Eq 'ORA-|PLS-|SP2-' "$log"; then exit 1; fi
test "$(grep -c 'OK: busqueda' "$log")" -eq 2

