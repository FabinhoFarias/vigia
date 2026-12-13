#!/bin/sh
set -eu

: "${VIGIA_APP_PASSWORD:?Defina VIGIA_APP_PASSWORD para criar a role de aplicação}"

psql --set=ON_ERROR_STOP=1 \
  --set=app_password="$VIGIA_APP_PASSWORD" \
  --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" \
  --command "CREATE ROLE vigia_app LOGIN PASSWORD :'app_password'"

psql --set=ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" <<'SQL'
GRANT CONNECT ON DATABASE vigia TO vigia_app;
GRANT USAGE ON SCHEMA public TO vigia_app;
ALTER DEFAULT PRIVILEGES FOR ROLE vigia_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO vigia_app;
ALTER DEFAULT PRIVILEGES FOR ROLE vigia_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO vigia_app;
SQL
