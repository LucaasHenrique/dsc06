#!/bin/sh
set -e

DATA_DIR="${DATA_DIR:-/app/data}"
UPLOADS_DIR="${UPLOADS_DIR:-/app/uploads}"

mkdir -p "$DATA_DIR" "$UPLOADS_DIR"

if [ "$(id -u)" = "0" ]; then
  NODE_UID="$(id -u node)"
  NODE_GID="$(id -g node)"

  for dir in "$DATA_DIR" "$UPLOADS_DIR"; do
    if [ "$(stat -c '%u' "$dir")" != "$NODE_UID" ] || [ "$(stat -c '%g' "$dir")" != "$NODE_GID" ]; then
      chown -R node:node "$dir"
    fi
  done

  exec gosu node "$@"
fi

exec "$@"
