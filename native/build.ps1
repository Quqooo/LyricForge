$ErrorActionPreference = 'Stop'
$env:PATH = "C:\msys64\ucrt64\bin;$env:PATH"
$nativeDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$rootDir = Split-Path -Parent $nativeDir
$distDir = Join-Path $rootDir 'dist'
$buildDir = Join-Path $nativeDir '.build'
$gcc = 'C:\msys64\ucrt64\bin\gcc.exe'
$gpp = 'C:\msys64\ucrt64\bin\g++.exe'

New-Item -ItemType Directory -Path $distDir -Force | Out-Null
New-Item -ItemType Directory -Path $buildDir -Force | Out-Null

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

Copy-Item -Path (Join-Path $nativeDir 'third_party\lib\onnxruntime.dll') -Destination (Join-Path $distDir 'onnxruntime.dll') -Force

Get-ChildItem $distDir | Where-Object { $_.Name -in @('lyricforge_native.dll', 'onnxruntime.dll') } | Select-Object Name, Length
