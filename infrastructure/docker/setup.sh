#!/bin/sh
set -eu
umask 077
for file in /database/password /auth/jwt /objects/password; do
  if [ ! -s "$file" ]; then
    openssl rand -hex 32 > "$file.tmp"
    chmod 444 "$file.tmp"
    mv "$file.tmp" "$file"
  fi
done
