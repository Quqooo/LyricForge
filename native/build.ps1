$ErrorActionPreference = 'Stop'
if (Test-Path 'C:\msys64\ucrt64\bin') {
  $env:PATH = "C:\msys64\ucrt64\bin;$env:PATH"
}
$nativeDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$rootDir = Split-Path -Parent $nativeDir
$distDir = Join-Path $rootDir 'dist'
$buildDir = Join-Path $nativeDir '.build'

$gccCmd = Get-Command 'gcc.exe' -ErrorAction SilentlyContinue
$gppCmd = Get-Command 'g++.exe' -ErrorAction SilentlyContinue
$gcc = if ($gccCmd) { $gccCmd.Source } else { 'C:\msys64\ucrt64\bin\gcc.exe' }
$gpp = if ($gppCmd) { $gppCmd.Source } else { 'C:\msys64\ucrt64\bin\g++.exe' }

New-Item -ItemType Directory -Path $distDir -Force | Out-Null
New-Item -ItemType Directory -Path $buildDir -Force | Out-Null

# 确保 Microsoft ONNX Runtime 1.20.1 (win-x64) 就绪并核对 SHA-256（CI 与全新克隆自动拉取）
$ortLibDir = Join-Path $nativeDir 'third_party\lib'
$ortDllPath = Join-Path $ortLibDir 'onnxruntime.dll'
$expectedOrtHash = '4CB41E89B8BF30578E1DD95E9C40292D61974A4BFCD666409302C4F0C5AA8CE0'
if (-not (Test-Path -LiteralPath $ortDllPath)) {
  Write-Output 'Downloading Microsoft ONNX Runtime 1.20.1 (win-x64)...'
  New-Item -ItemType Directory -Path $ortLibDir -Force | Out-Null
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $ortZip = Join-Path $buildDir 'onnxruntime-win-x64-1.20.1.zip'
  $ortExtract = Join-Path $buildDir 'onnxruntime-extract'
  $ortUrl = 'https://github.com/microsoft/onnxruntime/releases/download/v1.20.1/onnxruntime-win-x64-1.20.1.zip'
  Invoke-WebRequest -UseBasicParsing -Uri $ortUrl -OutFile $ortZip
  if (Test-Path -LiteralPath $ortExtract) { Remove-Item -LiteralPath $ortExtract -Recurse -Force }
  Expand-Archive -LiteralPath $ortZip -DestinationPath $ortExtract -Force
  $extractedDll = Join-Path $ortExtract 'onnxruntime-win-x64-1.20.1\lib\onnxruntime.dll'
  if (-not (Test-Path -LiteralPath $extractedDll)) {
    throw "未在下载包中找到 onnxruntime.dll：$extractedDll"
  }
  Copy-Item -LiteralPath $extractedDll -Destination $ortDllPath -Force
  Remove-Item -LiteralPath $ortZip -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $ortExtract -Recurse -Force -ErrorAction SilentlyContinue
}
$actualOrtHash = (Get-FileHash -LiteralPath $ortDllPath -Algorithm SHA256).Hash
if ($actualOrtHash -ne $expectedOrtHash) {
  throw "onnxruntime.dll SHA-256 校验失败：$actualOrtHash != $expectedOrtHash"
}

Write-Output 'Building Shine 3.1.1 (C static objects)...'
$shineDir = Join-Path $nativeDir 'third_party\shine'
$shineSources = Get-ChildItem -Path $shineDir -Filter '*.c' | Sort-Object Name
if ($shineSources.Count -eq 0) {
  throw "No Shine C sources found in $shineDir"
}

$shineObjs = @()
foreach ($src in $shineSources) {
  $obj = Join-Path $buildDir ($src.BaseName + '.o')
  & $gcc -std=gnu11 -O3 -c -I $shineDir $src.FullName -o $obj
  if ($LASTEXITCODE -ne 0) { throw "Shine C compile failed: $($src.Name)" }
  $shineObjs += $obj
}

Write-Output 'Building lyricforge_native.dll (x64)...'
$nlaDir = Join-Path $nativeDir 'nla_aligner'
$nlaSources = @(
  (Join-Path $nlaDir 'lyricalign\neri_lyricalign_ctc.cpp'),
  (Join-Path $nlaDir 'lyricalign\neri_lyricalign_mel.cpp'),
  (Join-Path $nlaDir 'lyricalign\neri_lyricalign_pron.cpp'),
  (Join-Path $nlaDir 'lyricalign\neri_lyricalign_resampler.cpp'),
  (Join-Path $nlaDir 'lyricalign\neri_lyricalign_session.cpp'),
  (Join-Path $nlaDir 'lyricalign\neri_lyricalign_song.cpp'),
  (Join-Path $nlaDir 'lyricalign\neri_lyricalign_words.cpp'),
  (Join-Path $nlaDir 'vocalsep\neri_vocalsep_fft.cpp'),
  (Join-Path $nlaDir 'vocalsep\neri_vocalsep_stft.cpp')
)

& $gpp -shared -O3 -mavx2 -mfma -std=c++17 -DUNICODE -D_UNICODE `
  -static -static-libgcc -static-libstdc++ `
  -I $nativeDir -I $nlaDir `
  (Join-Path $nativeDir 'plugin_main.cpp') `
  @nlaSources `
  @shineObjs `
  -o (Join-Path $distDir 'lyricforge_native.dll') `
  -lwinhttp -lole32 -luuid -lbcrypt
if ($LASTEXITCODE -ne 0) { throw 'lyricforge_native.dll build failed' }

Copy-Item -LiteralPath $ortDllPath -Destination (Join-Path $distDir 'onnxruntime.dll') -Force

Get-ChildItem $distDir | Where-Object { $_.Name -in @('lyricforge_native.dll', 'onnxruntime.dll') } | Select-Object Name, Length
