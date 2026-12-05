#!/bin/sh
set -eu

: "${DATABASE_URL:?Set DATABASE_URL}"
: "${SESSION_SECRET:?Set SESSION_SECRET}"
: "${PUBLIC_ORIGIN:?Set PUBLIC_ORIGIN}"
if [ "${#SESSION_SECRET}" -lt 32 ]; then
  echo "SESSION_SECRET must contain at least 32 characters" >&2
  exit 1
fi

# Apply migrations using the installed, locked CLI; never fetch at boot.
./node_modules/.bin/prisma migrate deploy
exec ./node_modules/.bin/react-router-serve ./build/server/index.js
