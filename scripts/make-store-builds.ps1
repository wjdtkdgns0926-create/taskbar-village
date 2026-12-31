$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Path $dist -Force | Out-Null
$dist = (Resolve-Path -LiteralPath $dist).Path
$build = Join-Path $dist ('.stores-' + [Guid]::NewGuid().ToString('N'))
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$csc = Join-Path $framework 'csc.exe'
$version = (Get-Content -Raw (Join-Path $root 'package.json') | ConvertFrom-Json).version
if (!(Test-Path -LiteralPath $csc)) { throw '.NET Framework C# compiler not found.' }
if ((& node -p 'process.arch') -ne 'x64') { throw 'Build requires x64 Node.js and Electron.' }
function Get-Sha256([string]$file) {
    $sha = [Security.Cryptography.SHA256]::Create()
    $stream = [IO.File]::OpenRead($file)
    try { return ([BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-','').ToLowerInvariant() }
    finally { $stream.Dispose(); $sha.Dispose() }
}
function Remove-CheckedFolder([string]$folder,[string]$expectedParent,[string]$expectedName) {
    $resolved = (Resolve-Path -LiteralPath $folder).Path
    if ([IO.Path]::GetDirectoryName($resolved) -ne $expectedParent -or [IO.Path]::GetFileName($resolved) -ne $expectedName) { throw 'Unexpected cleanup path.' }
    if ((Get-Item -LiteralPath $resolved).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Unexpected folder link.' }
    Remove-Item -LiteralPath $resolved -Recurse -Force
}
try {
    $common = Join-Path $build 'common'
    $resources = Join-Path $common 'resources\app'
    New-Item -ItemType Directory -Path $resources -Force | Out-Null
    Write-Host 'Preparing common store runtime...'
    Copy-Item -Path (Join-Path $root 'node_modules\electron\dist\*') -Destination $common -Recurse -Force
    Rename-Item -LiteralPath (Join-Path $common 'electron.exe') -NewName 'GlyphInvasion.exe'
    $defaultApp = Join-Path $common 'resources\default_app.asar'
    if (Test-Path -LiteralPath $defaultApp) { Remove-Item -LiteralPath $defaultApp }
    Copy-Item -LiteralPath (Join-Path $root 'src') -Destination $resources -Recurse
    # The standalone input adapter is not needed in store builds; no hook libraries are bundled.
    Remove-Item -LiteralPath (Join-Path $resources 'src\input-signal.js')
    $manifest = @{name='taskbar-village';version=$version;main='src/main.js';private=$true;description='Glyph Invasion'} | ConvertTo-Json
    [IO.File]::WriteAllText((Join-Path $resources 'package.json'),$manifest,[Text.UTF8Encoding]::new($false))
    $helperDir=Join-Path $common 'resources\input'
    New-Item -ItemType Directory -Path $helperDir | Out-Null
    & $csc '/nologo' '/target:exe' '/platform:x64' '/optimize+' '/codepage:65001' '/reference:System.Windows.Forms.dll' "/out:$helperDir\GlyphInputSignal.exe" (Join-Path $PSScriptRoot 'RawInputSignal.cs')
    if ($LASTEXITCODE -ne 0) { throw 'Raw input adapter compilation failed.' }
    & node (Join-Path $PSScriptRoot 'make-icon.js') (Join-Path $common 'GlyphInvasion.ico')
    if ($LASTEXITCODE -ne 0) { throw 'Icon generation failed.' }
    Copy-Item -LiteralPath (Join-Path $root 'store-preparation\release\store-privacy.txt'),(Join-Path $root 'store-preparation\release\store-third-party-notices.txt') -Destination $common
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    foreach($channel in @('steam','stove')) {
        $label=if($channel -eq 'steam'){'Steam'}else{'STOVE'}
        $name="GlyphInvasion-$label-$version-win-x64"
        $stage=Join-Path $build $name
        Copy-Item -LiteralPath $common -Destination $stage -Recurse
        [IO.File]::WriteAllText((Join-Path $stage 'resources\app\release-channel.json'),(@{channel=$channel} | ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false))
        $zip=Join-Path $build "$name.zip"
        Write-Host "Compressing $label build..."
        [IO.Compression.ZipFile]::CreateFromDirectory($stage,$zip,[IO.Compression.CompressionLevel]::Optimal,$false)
        $target=Join-Path $dist $name
        if(Test-Path -LiteralPath $target) {
            $marker=Get-Content -Raw -LiteralPath (Join-Path $target 'resources\app\release-channel.json') | ConvertFrom-Json
            if($marker.channel -ne $channel) { throw 'Existing build has a different channel.' }
            Remove-CheckedFolder $target $dist $name
        }
        Move-Item -LiteralPath $stage -Destination $target
        $out=Join-Path $dist "$name.zip"
        Copy-Item -LiteralPath $zip -Destination $out -Force
        $hash=Get-Sha256 $out
        [IO.File]::WriteAllText("$out.sha256","$hash  $name.zip`n",[Text.Encoding]::ASCII)
        Write-Host "$label : $target"
        Write-Host "SHA256: $hash"
    }
} finally {
    if(Test-Path -LiteralPath $build) { Remove-CheckedFolder $build $dist ([IO.Path]::GetFileName($build)) }
}
