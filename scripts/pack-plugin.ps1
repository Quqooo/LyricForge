param(
  [string]$Tag = ''
)

$ErrorActionPreference = 'Stop'
$rootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$distDir = Join-Path $rootDir 'dist'
$manifestPath = Join-Path $rootDir 'manifest.json'
$pkgPath = Join-Path $rootDir 'package.json'

$manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
$pkg = Get-Content -LiteralPath $pkgPath -Raw -Encoding UTF8 | ConvertFrom-Json

$ver = [string]$manifest.version
if ([string]::IsNullOrWhiteSpace($ver)) {
  throw 'manifest.json 缺少 version 字段'
}
if ([string]$pkg.version -ne $ver) {
  throw "版本不一致：manifest.json ($ver) != package.json ($($pkg.version))"
}
if (-not [string]::IsNullOrWhiteSpace($Tag)) {
  $normalizedTag = $Tag -replace '^v', ''
  if ($normalizedTag -ne $ver) {
    throw "发布标签 ($Tag) 与 manifest.json 版本 ($ver) 不一致"
  }
}

$required = @(
  'manifest.json',
  'main.js',
  'style.css',
  'lyricforge_native.dll',
  'onnxruntime.dll',
  'LICENSE',
  'THIRD_PARTY_NOTICES.md'
)

foreach ($f in $required) {
  $p = Join-Path $distDir $f
  if (-not (Test-Path -LiteralPath $p)) {
    throw "缺少待打包产物：$p（请先运行 npm run build）"
  }
}

$pluginName = "LyricForge-$ver.plugin"
$pluginPath = Join-Path $distDir $pluginName
$zipTmp = Join-Path $distDir "LyricForge-$ver.zip"

if (Test-Path -LiteralPath $pluginPath) { Remove-Item -LiteralPath $pluginPath -Force }
if (Test-Path -LiteralPath $zipTmp) { Remove-Item -LiteralPath $zipTmp -Force }

$filesToZip = $required | ForEach-Object { Join-Path $distDir $_ }
Compress-Archive -Path $filesToZip -DestinationPath $zipTmp -CompressionLevel Optimal -Force
Move-Item -LiteralPath $zipTmp -Destination $pluginPath -Force

$sumPath = Join-Path $distDir 'SHA256SUMS.txt'
$sumTargets = @($pluginName, 'lyricforge_native.dll', 'onnxruntime.dll', 'main.js')
$lines = foreach ($name in $sumTargets) {
  $h = (Get-FileHash -LiteralPath (Join-Path $distDir $name) -Algorithm SHA256).Hash.ToLowerInvariant()
  "$h  $name"
}
$lines | Set-Content -LiteralPath $sumPath -Encoding UTF8

Write-Output "Packed: $pluginPath ($( (Get-Item -LiteralPath $pluginPath).Length ) bytes)"
Get-Content -LiteralPath $sumPath
