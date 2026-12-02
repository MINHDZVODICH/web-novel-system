#!/bin/sh
set -e

TARGET="${DATA_DIR:-/data}"
mkdir -p "$TARGET"

if [ -f /seed/volume-data.tar.gz ]; then
  if [ "${FORCE_RESTORE:-0}" = "1" ] || { [ ! -d "$TARGET/pgdata" ] && [ -z "$(ls -A "$TARGET/storage/public/assets" 2>/dev/null)" ]; }; then
    echo "Restoring NovelVerse volume data into $TARGET..."
    tar -xzf /seed/volume-data.tar.gz -C "$TARGET"
  else
    echo "Existing data found in $TARGET; skipping restore (set FORCE_RESTORE=1 to overwrite)."
  fi
fi

mkdir -p "$TARGET/storage/public/assets" "$TARGET/storage/uploads"
chown -R 1000:1000 "$TARGET/storage"
