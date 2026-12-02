#!/data/data/com.termux/files/usr/bin/bash

set -Eeuo pipefail

cd "$(dirname "$0")"

echo "╔════════════════════════════╗"
echo "       ⚡ STICKER AI"
echo "      INSTALADOR 1.0"
echo "╚════════════════════════════╝"

if [ ! -d "/data/data/com.termux/files/usr" ]; then
    echo "❌ Este instalador requiere Termux."
    exit 1
fi

echo "🔄 Actualizando paquetes..."
pkg update -y

echo "📦 Instalando requisitos..."
pkg install -y nodejs-lts ffmpeg git

echo "📁 Preparando carpetas..."
mkdir -p temp auth_qr

echo "📦 Instalando dependencias..."
npm install

echo "🔧 Aplicando parche de sonido de 40 segundos..."

PATCH="patches/media.js"
TARGET="node_modules/wa-sound-sticker/src/media.js"

if [ ! -f "$PATCH" ]; then
    echo "❌ No se encuentra $PATCH"
    exit 1
fi

if [ ! -f "$TARGET" ]; then
    echo "❌ No se encuentra la dependencia wa-sound-sticker."
    exit 1
fi

cp "$PATCH" "$TARGET"

if ! grep -q 'DEFAULT_MAX_DURATION_SEC = 40' "$TARGET"; then
    echo "❌ No se pudo verificar el parche."
    exit 1
fi

echo "✅ Parche de 40 segundos aplicado."

echo "🔍 Comprobando código..."
node --check index.js

echo "🚀 Iniciando STICKER AI..."
node index.js
