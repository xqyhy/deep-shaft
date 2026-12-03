# 生产构建：直接调原生 esbuild.exe
#
# 为什么不用 vite build：vite 加载配置时要 spawn 一个 esbuild 子进程，
# 本机沙箱禁止进程创建管道，会直接 EPERM（见 .shots/build.txt 的历史记录）。
# 所以走和 build-tests.ps1 同一条已验证的路径：cmd /c 调原生二进制。
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# 跨平台查找 esbuild 二进制（win32-x64 / linux-x64 / darwin-arm64 ...）
$eb = $null
foreach ($d in (Get-ChildItem "node_modules\@esbuild" -Directory -ErrorAction SilentlyContinue)) {
  foreach ($cand in @("esbuild.exe", "esbuild")) {
    $p = Join-Path $d.FullName $cand
    if (Test-Path $p) { $eb = $p; break }
  }
  if ($eb) { break }
}
if (-not $eb) { throw "esbuild binary not found under node_modules/@esbuild (先 npm install)" }
if (-not (Test-Path "dist")) { New-Item -ItemType Directory -Force "dist" | Out-Null }
if (-not (Test-Path ".shots")) { New-Item -ItemType Directory -Force ".shots" | Out-Null }

# 单引号是必须的：cmd 原样透传，esbuild 才会把它当成 JS 字符串字面量。
# 换成双引号会被剥掉，production 变成标识符，运行时 ReferenceError → 白屏。
$define = "--define:process.env.NODE_ENV='production'"

cmd /c "$eb src\main.tsx --bundle --format=esm --jsx=automatic --loader:.tsx=tsx --minify $define --outfile=dist\main.js > .shots\bundle.log 2>&1"
if ($LASTEXITCODE -ne 0) { Get-Content .shots\bundle.log -Raw; throw "JS bundle failed" }

cmd /c "$eb src\index.css --bundle --minify --outfile=dist\main.css >> .shots\bundle.log 2>&1"
if ($LASTEXITCODE -ne 0) { Get-Content .shots\bundle.log -Raw; throw "CSS bundle failed" }

# ── 生成 dist/index.html ────────────────────────────────────────
# 以前这一步是手工复制，于是源 index.html 改了（favicon / meta）dist 不会跟着变。
# 现在从源文件派生：把 /src/main.tsx 换成 ./main.js，并注入样式表链接。
$srcHtml = Get-Content "index.html" -Raw
# 注意：PowerShell 的 -replace 只吃两个位置参数，第三个逗号会被当成额外参数。
# 所以先把替换串拼成变量，避免 "只能跟两个元素" 报错。
$scriptTag = '<script type="module" src="./main.js"></script>'
$styleTag = '  <link rel="stylesheet" href="./main.css" />'
$outHtml = $srcHtml -replace '<script type="module" src="/src/main\.tsx"></script>', $scriptTag
$outHtml = $outHtml -replace '</head>', ($styleTag + "`n  </head>")
if ($outHtml -notmatch 'main\.js') { throw "index.html 生成失败：没找到 main.js 引用" }
if ($outHtml -notmatch 'main\.css') { throw "index.html 生成失败：没找到 main.css 引用" }
Set-Content -Path "dist\index.html" -Value $outHtml -Encoding UTF8 -NoNewline

# 自检：判据是"产物里不再有 process.env"。
# 常量折叠后连 production 字面量都可能被消掉，所以不能拿它当判据；
# 但只要有 process.env 残留，浏览器里就是 ReferenceError → 白屏。
if (Select-String -Path dist\main.js -Pattern 'process\.env' -Quiet) {
  throw "define 注入失败：dist\main.js 里还有 process.env，运行时必白屏"
}

"HTML " + [math]::Round((Get-Item dist\index.html).Length / 1024, 1) + " KB"
"JS   " + [math]::Round((Get-Item dist\main.js).Length / 1024, 1) + " KB"
"CSS  " + [math]::Round((Get-Item dist\main.css).Length / 1024, 1) + " KB"
