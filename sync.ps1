$ErrorActionPreference = 'Stop'
$src = Split-Path -Parent $MyInvocation.MyCommand.Path
$dist = Join-Path $src 'dist'
$dst = 'D:\NCMPortable\BetterNCM\plugins_dev\LyricForge'

$required = @(
  'manifest.json',
  'main.js',
  'style.css',
  'lyricforge_native.dll',
  'onnxruntime.dll'
)

foreach ($f in $required) {
  $p = Join-Path $dist $f
  if (-not (Test-Path $p)) {
    throw "缺少构建产物：$p"
  }
}

# 禁止软链接源码或产物目录到 plugins_dev
if (Test-Path $dst) {
  $item = Get-Item $dst -Force
  if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
    throw "目标目录 $dst 为符号链接（ReparsePoint），已拒绝同步"
  }
} else {
  New-Item -ItemType Directory -Path $dst -Force | Out-Null
}

foreach ($f in $required) {
  $srcFile = Join-Path $dist $f
  $dstFile = Join-Path $dst $f
  $srcHash = (Get-FileHash $srcFile -Algorithm SHA256).Hash
  $needCopy = $true
  if (Test-Path $dstFile) {
    $dstHash = (Get-FileHash $dstFile -Algorithm SHA256).Hash
    if ($srcHash -eq $dstHash) {
      $needCopy = $false
    }
  }
  if ($needCopy) {
    Copy-Item -Path $srcFile -Destination $dstFile -Force
  }
  $verifyHash = (Get-FileHash $dstFile -Algorithm SHA256).Hash
  if ($verifyHash -ne $srcHash) {
    throw "哈希校验失败：$dstFile ($verifyHash != $srcHash)"
  }
}

Write-Output "SYNCED to $dst"
Get-ChildItem $dst | Select-Object Name, Length
