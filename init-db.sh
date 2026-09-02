#!/bin/bash
set -e

trap 'echo "An error occurred. Exiting..."; exit 1' ERR

cmd="$@"

# Construct DATABASE_URL from environment variables if not already set
if [ -z "$DATABASE_URL" ]; then
  export DATABASE_URL="postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@${POSTGRES_HOST}:${POSTGRES_PORT}/${POSTGRES_DB}"
fi

# Schema work runs as the owner; the application does not. DATABASE_URL is the
# application's role, which deliberately cannot create tables -- and on a first
# boot has not been created yet, because the statement that creates it is below.
# Falling back to DATABASE_URL leaves single-role deployments working unchanged.
ADMIN_URL="${ADMIN_DATABASE_URL:-$DATABASE_URL}"

echo "Waiting for PostgreSQL to be ready..."
until pg_isready -d "$ADMIN_URL" -q; do
  echo "PostgreSQL is unavailable - sleeping 2s..."
  sleep 2
done
echo "PostgreSQL is ready!"

echo "Applying database migrations..."
if ! DATABASE_URL="$ADMIN_URL" npx prisma migrate deploy 2>/dev/null; then
  # P3005: existing DB without migration history (from db push).
  # Create empty migration table so migrate deploy can run.
  # 0_init is fully idempotent — safe on any DB state.
  echo "Existing database detected. Creating migration table..."
  DATABASE_URL="$ADMIN_URL" npx prisma db execute --stdin <<< 'CREATE TABLE IF NOT EXISTS "_prisma_migrations" ("id" VARCHAR(36) PRIMARY KEY NOT NULL, "checksum" VARCHAR(64) NOT NULL, "finished_at" TIMESTAMPTZ, "migration_name" VARCHAR(255) NOT NULL, "logs" TEXT, "rolled_back_at" TIMESTAMPTZ, "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(), "applied_steps_count" INTEGER NOT NULL DEFAULT 0)'
  DATABASE_URL="$ADMIN_URL" npx prisma migrate deploy
fi

echo "Creating application role..."
# Double-quoted, so the password can come from the environment. That means the
# PL/pgSQL dollar-quotes have to be escaped -- bare $$ is the shell's own PID.
DATABASE_URL="$ADMIN_URL" npx prisma db execute --stdin <<< "
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'wrms_app') THEN
    CREATE ROLE wrms_app LOGIN PASSWORD '${WRMS_APP_PASSWORD:-change-me}' NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
END
\$\$;
GRANT USAGE ON SCHEMA public TO wrms_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO wrms_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO wrms_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO wrms_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO wrms_app;
"
echo "Role wrms_app configured!"

echo "Migrations applied successfully!"

# Photo embedding is the one thing here that depends on a native module, and
# sharp's prebuilt binaries need an x86-64-v2 CPU. Some virtualised hosts do not
# advertise one — Proxmox's default kvm64 processor model, for instance, reports
# a baseline x86-64 even on modern hardware. Report it at boot rather than
# leaving it to be found when a certificate comes out without its photos.
# Never fatal: everything else in the app works without it.
if ! sharp_error=$(node -e "require('sharp')" 2>&1); then
  echo "WARNING: sharp could not be loaded. Inspection certificates will render without photos."
  echo "$sharp_error" | sed 's/^/  /'
fi

echo "Starting application..."
exec $cmd
