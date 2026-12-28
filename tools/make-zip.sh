#!/bin/sh
# Makes build/syntyche-2d12.zip. Build the compendiums first (see README.md).
set -eu
cd "$(dirname "$0")/.."
test -d packs || { echo "Build the compendiums first: cd tools, npm ci, npm run build." >&2; exit 1; }
rm -rf build/syntyche-2d12 build/syntyche-2d12.zip
mkdir -p build/syntyche-2d12
cp -r LICENSE NOTICE.md README.md lang module packs styles syntyche.mjs system.json templates build/syntyche-2d12/
cd build
zip -qr syntyche-2d12.zip syntyche-2d12
echo "Made build/syntyche-2d12.zip"
