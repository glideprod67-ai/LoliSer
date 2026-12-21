#!/bin/sh
# Локальный запуск LoliSer: sh start.sh [порт]
PORT="${1:-8080}"
DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR" || exit 1
if command -v python3 >/dev/null 2>&1; then
  exec python3 serve.py "$PORT"
fi
echo "Не найден python3. Установи: apk add python3 — или открой index.html в браузере."
exit 1
