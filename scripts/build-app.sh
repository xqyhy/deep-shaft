#!/usr/bin/env bash
# 跨平台构建脚本（Linux / macOS / WSL）
# 本机（Windows）用 scripts/build-app.ps1；这里给目标机一个等价的 POSIX 版本。
# 逻辑一样：直接调原生 esbuild，不走 vite build
# （vite 加载配置时要 spawn esbuild 子进程，在受限沙箱里会 EPERM）。
set -euo pipefail
cd "$(dirname "$0")/.."

EB_DIR=$(ls -d node_modules/@esbuild/*/ 2>/dev/null | head -n1 || true)
if [ -z "$EB_DIR" ]; then
  echo "找不到 esbuild 二进制，先跑 npm install" >&2
  exit 1
fi
EB="$EB_DIR"esbuild
if [ ! -x "$EB" ]; then
  echo "esbuild 不可执行：$EB" >&2
  exit 1
fi

mkdir -p dist .shots

"$EB" src/main.tsx --bundle --format=esm --jsx=automatic --loader:.tsx=tsx --minify --define:process.env.NODE_ENV="'production'" --outfile=dist/main.js
"$EB" src/index.css --bundle --minify --outfile=dist/main.css

if grep -q "process.env" dist/main.js; then
  echo "define 注入失败：dist/main.js 里还有 process.env" >&2
  exit 1
fi

# 从源 index.html 派生 dist/index.html
sed 's|src="/src/main\.tsx"|src="./main.js"|' index.html | sed 's|</head>|  <link rel="stylesheet" href="./main.css" />\n  </head>|' > dist/index.html

echo "HTML $(wc -c < dist/index.html) B"
echo "JS   $(wc -c < dist/main.js) B"
echo "CSS  $(wc -c < dist/main.css) B"