#!/bin/sh
set -eu
umask 077
if [ ! -e .env ]; then
  ( set -C
    printf 'DB_PASS=%s\nMQ_PASS=%s\nGRAFANA_PASS=%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" > .env
  )
fi
