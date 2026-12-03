# 用原生 esbuild 打包测试（不经过 node 的 spawn，绕开沙箱 EPERM）
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# esbuild 的平台包名随系统不同：win32-x64 / linux-x64 / darwin-arm64 ...
# 以前写死 win32-x64，换到 Linux/macOS 直接找不到二进制。
$eb = $null
foreach ($d in (Get-ChildItem "node_modules\@esbuild" -Directory -ErrorAction SilentlyContinue)) {
  foreach ($cand in @("esbuild.exe", "esbuild")) {
    $p = Join-Path $d.FullName $cand
    if (Test-Path $p) { $eb = $p; break }
  }
  if ($eb) { break }
}
$out = ".testbuild"
if (-not $eb) { throw "esbuild binary not found under node_modules/@esbuild (先 npm install)" }
if (Test-Path $out) { Remove-Item -Recurse -Force $out }
New-Item -ItemType Directory -Force $out | Out-Null

$shim = ((Join-Path $root "test\vitest-shim.mjs") -replace "\\", "/")

$tests = Get-ChildItem -Path src -Recurse -Filter "*.test.ts"
$fail = 0
foreach ($t in $tests) {
  $name = $t.BaseName
  $rel  = $t.FullName.Substring($root.Length + 1) -replace "\\", "/"
  cmd /c "$eb `"$rel`" --bundle --platform=node --format=esm --outfile=`"$out/$name.mjs`" --log-level=error --alias:vitest=`"$shim`" > $out/build-$name.log 2>&1"
  if ($LASTEXITCODE -ne 0) {
    "BUILD FAIL $name"
    Get-Content "$out/build-$name.log" -Raw
    $fail++
  }
}
if ($fail -gt 0) { exit 1 }
"built $($tests.Count) test bundles"
