#!/bin/sh
set -eu
export APP_DB_PASSWORD="$(cat /run/secrets/postgres_app)"
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<'SQL'
\getenv app_password APP_DB_PASSWORD
CREATE ROLE lol_app LOGIN PASSWORD :'app_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE DATABASE lol OWNER lol_app;
REVOKE ALL ON DATABASE lol FROM PUBLIC;
GRANT CONNECT ON DATABASE lol TO lol_app;
SQL
unset APP_DB_PASSWORD
