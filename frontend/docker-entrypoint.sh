#!/bin/sh
set -e

if [ -d /data ]; then
  mkdir -p /data/storage/public/assets /data/storage/uploads
  if [ -d /app/storage-seed/public/assets ] && [ -z "$(ls -A /data/storage/public/assets 2>/dev/null)" ]; then
    cp -a /app/storage-seed/public/assets/. /data/storage/public/assets/
  fi
  rm -rf /app/storage
  ln -s /data/storage /app/storage
elif [ ! -e /app/storage ]; then
  ln -s /app/storage-seed /app/storage
fi

exec "$@"
