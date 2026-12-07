#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="${1:-/storage/emulated/0/Download/app}"

latest="$(find "$SRC" -maxdepth 1 -type f -name '*.apk' -printf '%T@ %p\n' | sort -nr | head -1 | cut -d' ' -f2-)"
if [ -z "$latest" ]; then
  echo "Nenhum APK encontrado em $SRC" >&2
  exit 1
fi

mkdir -p "$ROOT/public/downloads"
cp "$latest" "$ROOT/public/downloads/XcreenFlix.apk"
printf 'APK sincronizado: %s\n' "$latest"
printf 'Publicado em: %s\n' "$ROOT/public/downloads/XcreenFlix.apk"
