#!/bin/sh
set -eu
printf 'Administrator email: '
IFS= read -r BOOTSTRAP_ADMIN_EMAIL
printf 'Display name: '
IFS= read -r BOOTSTRAP_ADMIN_NAME
printf 'Password (8–128 characters with uppercase, lowercase, a number and a special character): '
trap 'stty echo' EXIT
stty -echo
IFS= read -r BOOTSTRAP_ADMIN_PASSWORD
stty echo
printf '\n'
export BOOTSTRAP_ADMIN_EMAIL BOOTSTRAP_ADMIN_NAME BOOTSTRAP_ADMIN_PASSWORD
exec sh /api-start.sh node dist/src/auth/bootstrap-admin.js
