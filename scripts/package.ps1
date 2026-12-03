# ============================================================================
# 打包脚本 · 产出可部署到另一台机器的压缩包
# ----------------------------------------------------------------------------
# 两个包，用途不同：
#
#   deep-shaft-dist.zip          【只含 dist/】—— 部署到任意静态服务器，
#                                 解压即用，不需要 Node、不需要构建。
#
#   deep-shaft-source.zip        【完整源码】—— 需要在目标机 npm install 后
#                                 npm run build；适合要继续开发的情况。
#
# 刻意排除的目录（都是本机缓存，占 280MB 且对目标机无意义）：
#   node_modules / .chrome-profile* / .npmcache / .testbuild / .shots
#   BACKUP_orig / .bin / out / probe6 / .test-bundle.mjs
# ============================================================================
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$outDir = Join-Path $root "release"
if (Test-Path $outDir) { Remove-Item -Recurse -Force $outDir }
New-Item -ItemType Directory -Force $outDir | Out-Null

# ── 1. 先确保 dist 是最新的 ──────────────────────────────────────
# 注意：这里【不能】写 `& pwsh -File scripts\build-app.ps1` ——
# 本机沙箱禁止嵌套 pwsh 捕获管道（dotnet pipe denied）。直接内联同样的命令。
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
$define = "--define:process.env.NODE_ENV='production'"
cmd /c "$eb src\main.tsx --bundle --format=esm --jsx=automatic --loader:.tsx=tsx --minify $define --outfile=dist\main.js > .shots\bundle.log 2>&1"
if ($LASTEXITCODE -ne 0) { Get-Content .shots\bundle.log -Raw; throw "JS bundle failed" }
cmd /c "$eb src\index.css --bundle --minify --outfile=dist\main.css >> .shots\bundle.log 2>&1"
if ($LASTEXITCODE -ne 0) { Get-Content .shots\bundle.log -Raw; throw "CSS bundle failed" }
if (Select-String -Path dist\main.js -Pattern 'process\.env' -Quiet) { throw "define 注入失败" }

# dist 里只保留部署真正需要的东西：预览页是开发工具，不进包
$distStage = Join-Path $outDir "dist"
New-Item -ItemType Directory -Force $distStage | Out-Null
Copy-Item (Join-Path $root "dist\index.html") $distStage
Copy-Item (Join-Path $root "dist\main.js")    $distStage
Copy-Item (Join-Path $root "dist\main.css")   $distStage
# 自带一个零依赖服务器：目标机只需有 Node，不需要联网装 serve/http-server
Copy-Item (Join-Path $root "scripts\serve.mjs") $distStage

# 部署说明随 dist 一起走：目标机的人打开就知道怎么起服务
$deploy = @'
# 深井 · DEEP SHAFT —— 部署说明

纯静态站点。目标机只需要 **Node.js 18+**，不用联网、不用 npm install、不用构建。

## 包里有什么

    index.html      入口页
    main.js         全部游戏逻辑（单文件 ES Module，约 380 KB）
    main.css        样式
    serve.mjs       自带的零依赖本地服务器
    部署说明.md     本文件

## 跑起来（一条命令）

    node serve.mjs

会自动打开 http://localhost:8080/ 。换端口就带个数字：

    node serve.mjs 9000

`serve.mjs` 只用 Node 内置模块（http / fs / path），**不需要 npm install**，
也不需要 `npx serve`（那个要先联网下载）。端口被占会自动顺延到下一个。

## 怎么确认它真的跑起来了

终端会打印：

    深井 · DEEP SHAFT
    打开地址: http://localhost:8080/

浏览器里出现标题「深井 / DEEP SHAFT」和底部「下 潜」按钮 —— JS 加载成功。
点「下 潜」，左上角出现 `HP 100 MANA 60`、右上角出现雷达 —— 引擎跑起来了。

如果白屏，按 F12 看 Console：

- `Failed to load module script` —— 你是用 file:// 双击打开的，改用 node serve.mjs。
- `404 main.js` —— 起的服务不在这个目录，检查是不是漏放了文件。
- 什么都没报但空白 —— 用无痕窗口试，排除浏览器插件干扰。

## 为什么不能直接双击 index.html

浏览器会以 file:// 协议打开，ES Module 会被 CORS 策略拦掉，页面白屏。
必须通过 http 提供 —— 这就是 serve.mjs 的作用。

## 换成别的服务器也行

任何静态服务器都能托管这 4 个文件，只要保证两点：

1. `.js` 以 `application/javascript` / `text/javascript` 返回（部分老服务器默认发 text/plain，会白屏）；
2. 用相对路径访问即可，`index.html` 里引用的是 `./main.js` 和 `./main.css`，
   所以部署到子目录（如 `https://example.com/game/`）也能直接跑。

Nginx 示例：

    server {
        listen 80;
        root /var/www/deep-shaft;
        index index.html;
        location / { try_files $uri $uri/ /index.html; }
    }

## 存档

进度存在浏览器 localStorage，跟着域名+端口走。
换端口（8080 → 9000）等于换了一个存档位，不会有旧进度。

## 已知要求

- Node.js 18+（serve.mjs 用了 node: 前缀的内置模块）
- 浏览器需支持 ES2020 与 WebAudio（Chrome / Edge / Firefox / Safari 近三年版本均可）
- 首次进入需要一次点击才会启动音频（浏览器自动播放策略）
- 建议 1280×800 以上窗口；低于 900px 宽时右侧任务面板会自动收起
- 键鼠操作：A/D 移动、W 喷气、鼠标左键射击、E 交互、1/2 换枪、B 改装台、F 血瓶
'@
Set-Content -Path (Join-Path $distStage "部署说明.md") -Value $deploy -Encoding UTF8

Compress-Archive -Path "$distStage\*" -DestinationPath (Join-Path $outDir "deep-shaft-dist.zip") -Force

# ── 2. 源码包：白名单式复制，不靠排除法 ──────────────────────────
$srcStage = Join-Path $outDir "deep-shaft"
New-Item -ItemType Directory -Force $srcStage | Out-Null

$include = @(
  "src", "scripts", "test",
  # README 里引用的截图（docs/shots/*.png）必须一起走，否则 clone 后图全是叉
  "docs",
  "index.html", "package.json", "package-lock.json",
  "tsconfig.json", "vite.config.ts", "postcss.config.js", "tailwind.config.js",
  "README.md", "DESIGN_AUDIT.md", ".gitignore"
)
foreach ($item in $include) {
  $p = Join-Path $root $item
  if (-not (Test-Path $p)) { Write-Warning "skip missing: $item"; continue }
  Copy-Item $p -Destination $srcStage -Recurse -Force
}

# 清掉只在【本机开发期】有用、换机器就废的文件：
#   shoot.ps1 —— 依赖 I:\DSH\.agents\skills\{design-qa,a11y-audit}，目标机没有
$devOnly = @("scripts\shoot.ps1")
foreach ($f in $devOnly) {
  $p = Join-Path $srcStage $f
  if (Test-Path $p) {
    Remove-Item $p -Force
    Write-Host "excluded (dev-only): $f"
  }
}

# 源码包里同样附一份已构建的 dist，方便"先跑起来再折腾"
Copy-Item $distStage -Destination (Join-Path $srcStage "dist") -Recurse -Force

Compress-Archive -Path "$srcStage\*" -DestinationPath (Join-Path $outDir "deep-shaft-source.zip") -Force

# ── 3. 报告 ──────────────────────────────────────────────────────
Get-ChildItem $outDir -Filter *.zip | ForEach-Object {
  "{0,-26} {1,8:N2} MB" -f $_.Name, ($_.Length / 1MB)
}
