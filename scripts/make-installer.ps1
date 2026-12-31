$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Path $dist -Force | Out-Null
$dist = (Resolve-Path $dist).Path
$build = Join-Path $dist ('.build-' + [Guid]::NewGuid().ToString('N'))
$stage = Join-Path $build 'payload'
$app = Join-Path $stage 'app'
$appResources = Join-Path $app 'resources\app'
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$csc = Join-Path $framework 'csc.exe'
$version = (Get-Content -Raw (Join-Path $root 'package.json') | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Expected a numeric major.minor.patch version.' }
$output = Join-Path $dist "GlyphInvasion-Setup-$version-win-x64.exe"
if (!(Test-Path -LiteralPath $csc)) { throw '.NET Framework C# compiler not found.' }
if ((& node -p 'process.arch') -ne 'x64') { throw 'Build requires x64 Node.js and Electron.' }
try {
    New-Item -ItemType Directory -Path $appResources -Force | Out-Null
    Write-Host 'Copying Electron and runtime dependencies...'
    Copy-Item -Path (Join-Path $root 'node_modules\electron\dist\*') -Destination $app -Recurse -Force
    Rename-Item -LiteralPath (Join-Path $app 'electron.exe') -NewName 'GlyphInvasion.exe'
    $defaultApp = Join-Path $app 'resources\default_app.asar'
    if (Test-Path -LiteralPath $defaultApp) { Remove-Item -LiteralPath $defaultApp }
    Copy-Item -LiteralPath (Join-Path $root 'src'),(Join-Path $root 'package.json') -Destination $appResources -Recurse
    $modules = Join-Path $appResources 'node_modules'
    New-Item -Type Directory -Path $modules | Out-Null
    foreach ($name in @('uiohook-napi','node-gyp-build')) {
        Copy-Item -LiteralPath (Join-Path $root "node_modules\$name") -Destination $modules -Recurse
    }
    if (!(Test-Path -LiteralPath (Join-Path $modules 'uiohook-napi\prebuilds\win32-x64\uiohook-napi.node'))) { throw 'Native x64 input library missing.' }
    $icon = Join-Path $app 'GlyphInvasion.ico'
    & node (Join-Path $PSScriptRoot 'make-icon.js') $icon
    if ($LASTEXITCODE -ne 0) { throw 'Icon generation failed.' }
    $source = Join-Path $PSScriptRoot 'WindowsSetup.cs'
    $versionSource = Join-Path $build 'SetupVersion.cs'
    [IO.File]::WriteAllText($versionSource,('[assembly: System.Reflection.AssemblyVersion("' + $version + '.0")]'),[Text.Encoding]::ASCII)
    $common = @('/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001',"/win32icon:$icon",'/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll','/reference:Microsoft.CSharp.dll',"/reference:$framework\System.IO.Compression.dll","/reference:$framework\System.IO.Compression.FileSystem.dll")
    & $csc @common '/define:UNINSTALLER' "/out:$stage\Uninstall.exe" $source $versionSource
    if ($LASTEXITCODE -ne 0) { throw 'Uninstaller compilation failed.' }
    Write-Host 'Compressing offline Windows package...'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = Join-Path $build 'payload.zip'
    [IO.Compression.ZipFile]::CreateFromDirectory($stage,$zip,[IO.Compression.CompressionLevel]::Optimal,$false)
    Write-Host 'Compiling setup executable...'
    $tempSetup = Join-Path $build 'Setup.exe'
    & $csc @common "/resource:$zip,payload.zip" "/out:$tempSetup" $source $versionSource
    if ($LASTEXITCODE -ne 0) { throw 'Installer compilation failed.' }
    Copy-Item -LiteralPath $tempSetup -Destination $output -Force
    $sha = [Security.Cryptography.SHA256]::Create()
    $stream = [IO.File]::OpenRead($output)
    try { $hash = ([BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-','').ToLowerInvariant() }
    finally { $stream.Dispose(); $sha.Dispose() }
    [IO.File]::WriteAllText("$output.sha256", "$hash  $([IO.Path]::GetFileName($output))`n", [Text.Encoding]::ASCII)
    Write-Host "Installer: $output"
    Write-Host "SHA256: $hash"
} finally {
    if (Test-Path -LiteralPath $build) {
        $resolved = (Resolve-Path -LiteralPath $build).Path
        if ([IO.Path]::GetDirectoryName($resolved) -ne $dist -or ![IO.Path]::GetFileName($resolved).StartsWith('.build-')) { throw 'Invalid build cleanup path.' }
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
