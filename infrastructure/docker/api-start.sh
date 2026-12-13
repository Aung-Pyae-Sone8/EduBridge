#!/bin/sh
set -eu
export DATABASE_URL="postgresql://edubridge:$(cat /database/password)@postgres:5432/edubridge"
export AUTH_JWT_SECRET="$(cat /auth/jwt)"
export S3_SECRET_ACCESS_KEY="$(cat /objects/password)"
if [ "$#" -gt 0 ]; then
  exec "$@"
fi
node_modules/.bin/prisma migrate deploy
exec node dist/src/main.js
