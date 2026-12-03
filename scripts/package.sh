#!/usr/bin/env bash
# 跨平台打包（Linux / macOS / WSL），与 scripts/package.ps1 等价。
set -euo pipefail
cd "$(dirname "$0")/.."
bash scripts/build-app.sh
rm -rf release && mkdir -p release/dist
cp dist/index.html dist/main.js dist/main.css release/dist/
( cd release/dist && zip -qr ../deep-shaft-dist.zip . )
mkdir -p release/deep-shaft
for item in src scripts test index.html package.json package-lock.json tsconfig.json vite.config.ts postcss.config.js tailwind.config.js README.md DESIGN_AUDIT.md .gitignore; do
  if [ -e "$item" ]; then cp -R "$item" release/deep-shaft/; fi
done
cp -R release/dist release/deep-shaft/dist
( cd release && zip -qr deep-shaft-source.zip deep-shaft )
ls -lh release/*.zip