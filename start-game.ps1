[CmdletBinding()]
param([ValidateRange(1,65535)][int]$Port = 8088, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$mime = @{'.html'='text/html; charset=utf-8'; '.css'='text/css; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.mjs'='text/javascript; charset=utf-8'; '.webmanifest'='application/manifest+json; charset=utf-8'}
$root = [IO.Path]::GetFullPath($PSScriptRoot)
# Fail early if only part of the archive was extracted.
foreach ($asset in 'index.html','styles.css','online.css','src/room.js','src/heat.js','manifest.webmanifest','.nojekyll','src/main.js','src/highland.js','src/valley.js','src/trials.js','src/gyro.js','src/climber.js','src/tower.js','src/festival.js','src/finish.js','src/interactions.js','src/physics.js','src/weapons.js','src/arena.js','src/world.js','src/parts.js','src/skyway.js','src/aero.js','src/suspension.js','src/ui.js','src/race.js','src/track.js','src/coast.js','src/presets.js','src/builder.js','src/audio.js','src/particles.js','src/ai.js','src/obstacles.js','src/randomizer.js','vendor/three.module.min.js','vendor/rapier.mjs') {
    if (![IO.File]::Exists((Join-Path $root $asset))) { throw "缺少文件 $asset，请完整解压 V14.1 游戏包。" }
}
function Get-GameFile([string]$path) {
    $path = [Uri]::UnescapeDataString($path)
    if ($path -eq '/') { $path = '/index.html' }
    if ($path -cnotmatch '^/(index\.html|styles\.css|online\.css|manifest\.webmanifest|vendor/[a-zA-Z0-9._-]+\.(js|mjs)|src/[a-zA-Z0-9._-]+\.js)\z') { return }
    $file = Join-Path $root $path.Substring(1)
    if ([IO.File]::Exists($file)) { return $file }
}
function Show-GameUrl([string]$url) {
    Write-Host "左纳乌怪车工坊 V14.1 好友联机版 · 本地单机入口    $url"
    Write-Host '游玩期间请保留此窗口。按 Ctrl+C 停止本地服务。'
    if (!$NoBrowser) { Start-Process -FilePath $url }
}
# Restricted Windows sessions can disable HTTP.sys entirely.
function Start-GameTcpServer {
    foreach ($p in $Port..([Math]::Min(65535, $Port + 25))) {
        $tcp = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $p)
        try { $tcp.Start(); break } catch { $lastFailure = $_; $tcp.Stop(); $tcp = $null }
    }
    if (!$tcp) { throw $lastFailure }
    try {
        Show-GameUrl "http://127.0.0.1:$p/"
        while ($true) {
            if (!$tcp.Pending()) { Start-Sleep -Milliseconds 10; continue }
            $client = $tcp.AcceptTcpClient()
            try {
                $stream = $client.GetStream()
                $stream.ReadTimeout = 1200
                $stream.WriteTimeout = 3000
                $reader = [IO.StreamReader]::new($stream, [Text.Encoding]::ASCII)
                $line = $reader.ReadLine()
                if ($line -cnotmatch '^(GET|HEAD) (/[^ ]*) HTTP/1\.[01]$') { continue }
                $method = $Matches[1]
                $file = Get-GameFile ($Matches[2].Split('?')[0])
                for ($i = 0; $i -lt 100 -and $reader.ReadLine(); $i++) { }
                $status = '404 Not Found'
                $type = 'text/plain'
                $data = [byte[]]@()
                if ($file) {
                    $status = '200 OK'
                    $type = $mime[[IO.Path]::GetExtension($file)]
                    $data = [IO.File]::ReadAllBytes($file)
                }
                $header = [Text.Encoding]::ASCII.GetBytes("HTTP/1.1 $status`r`nContent-Type: $type`r`nContent-Length: $($data.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n")
                $stream.Write($header,0,$header.Length)
                if ($method -eq 'GET') { $stream.Write($data,0,$data.Length) }
            } catch [IO.IOException] { } finally { $client.Close() }
        }
    } finally { $tcp.Stop() }
}
if (![Net.HttpListener]::IsSupported) { Start-GameTcpServer; return }
$server = $null
foreach ($p in $Port..([Math]::Min(65535, $Port + 25))) {
    foreach ($hostName in @('localhost','127.0.0.1')) {
        $server = New-Object System.Net.HttpListener
        $url = "http://$hostName" + ":$p/"
        $server.Prefixes.Add($url)
        try { $server.Start(); break }
        catch { $lastFailure = $_; $server.Close(); $server = $null }
    }
    if ($server) { break }
}
if (!$server) { Start-GameTcpServer; return }
try {
    Show-GameUrl $url
    while ($server.IsListening) {
        $pending = $server.GetContextAsync()
        while (!$pending.Wait(250)) { }
        $context = $pending.Result
        $request = $context.Request
        $response = $context.Response
        try {
            if ($request.HttpMethod -notin 'GET','HEAD') { $response.StatusCode = 405; continue }
            $file = Get-GameFile $request.Url.AbsolutePath
            if (!$file) { $response.StatusCode = 404; continue }
            $bytes = [IO.File]::ReadAllBytes($file)
            $response.ContentType = $mime[[IO.Path]::GetExtension($file)]
            $response.Headers['Cache-Control'] = 'no-cache'
            $response.ContentLength64 = $bytes.Length
            if ($request.HttpMethod -eq 'GET') { $response.OutputStream.Write($bytes,0,$bytes.Length) }
        } catch [System.Net.HttpListenerException] {
            # The player may have closed or refreshed a tab.
        } catch {
            Write-Warning $_.Exception.Message
            $response.StatusCode = 500
        } finally { $response.Close() }
    }
} finally { $server.Close() }
