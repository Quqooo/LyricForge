param(
  [string]$TargetDir = $env:LYRICFORGE_DEPLOY_DIR
)

$ErrorActionPreference = 'Stop'
$src = Split-Path -Parent $MyInvocation.MyCommand.Path
$dist = Join-Path $src 'dist'

if ([string]::IsNullOrWhiteSpace($TargetDir)) {
  throw "请通过 -TargetDir 参数或环境变量 LYRICFORGE_DEPLOY_DIR 指定 BetterNCM plugins_dev 目标目录，例如：`n  .\sync.ps1 -TargetDir `"D:\NCMPortable\BetterNCM\plugins_dev\LyricForge`""
}
$dst = $TargetDir

$required = @(
  'manifest.json',
  'main.js',
  'style.css',
  'lyricforge_native.dll'
)

foreach ($f in $required) {
  $p = Join-Path $dist $f
  if (-not (Test-Path -LiteralPath $p)) {
    throw "缺少构建产物：$p（请先运行 npm run build）"
  }
}

# 禁止软链接源码或产物目录到 plugins_dev
if (Test-Path -LiteralPath $dst) {
  $item = Get-Item -LiteralPath $dst -Force
  if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
    throw "目标目录 $dst 为符号链接（ReparsePoint），已拒绝同步"
  }
} else {
  New-Item -ItemType Directory -Path $dst -Force | Out-Null
}

foreach ($f in $required) {
  $srcFile = Join-Path $dist $f
  $dstFile = Join-Path $dst $f
  $srcHash = (Get-FileHash -LiteralPath $srcFile -Algorithm SHA256).Hash
  $needCopy = $true
  if (Test-Path -LiteralPath $dstFile) {
    $dstHash = (Get-FileHash -LiteralPath $dstFile -Algorithm SHA256).Hash
    if ($srcHash -eq $dstHash) {
      $needCopy = $false
    }
  }
  if ($needCopy) {
    Copy-Item -LiteralPath $srcFile -Destination $dstFile -Force
  }
  $verifyHash = (Get-FileHash -LiteralPath $dstFile -Algorithm SHA256).Hash
  if ($verifyHash -ne $srcHash) {
    throw "哈希校验失败：$dstFile ($verifyHash != $srcHash)"
  }
}

# 清理旧版随插件目录同步的 onnxruntime.dll（现已改为运行时按需下载至 <LyricForge>\runtime\）
$staleOrt = Join-Path $dst 'onnxruntime.dll'
if (Test-Path -LiteralPath $staleOrt) {
  Remove-Item -LiteralPath $staleOrt -Force -ErrorAction SilentlyContinue
}

Write-Output "SYNCED to $dst"
Get-ChildItem -LiteralPath $dst | Select-Object Name, Length
