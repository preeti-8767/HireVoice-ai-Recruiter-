$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$ownerFile = Join-Path $PSScriptRoot '.env.phone-owner'
$gatewayFile = Join-Path $PSScriptRoot '.env.phone-gateway'
$apiBase = 'http://127.0.0.1:5001'
$callbackBase = 'http://127.0.0.1:5002'
$nodeExe = (Get-Command node.exe).Source

function Get-ListenerOwner([int]$port) {
    foreach ($line in (netstat.exe -ano -p tcp)) {
        if ($line -match "^\s*TCP\s+127\.0\.0\.1:${port}\s+\S+\s+LISTENING\s+(\d+)\s*$") {
            return Get-Process -Id ([int]$Matches[1]) -ErrorAction Stop
        }
    }
}

function Start-HireVoice {
    $server = Start-Process $nodeExe -ArgumentList 'backend/server.js' -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru
    for ($i = 0; $i -lt 30; $i++) {
        if ($server.HasExited) { throw 'HireVoice exited during startup. Check port 5001.' }
        try { $health = Invoke-RestMethod "$apiBase/api/health" -TimeoutSec 4 } catch { $health = $null }
        if ($health.success -and (Get-ListenerOwner 5001).Id -eq $server.Id) {
            @{ id = $server.Id; started = $server.StartTime.ToUniversalTime().Ticks.ToString() } |
                ConvertTo-Json | Set-Content -LiteralPath $ownerFile
            return $health
        }
        Start-Sleep -Milliseconds 400
    }
    throw 'HireVoice did not return a successful health check.'
}

Write-Host 'Connect HireVoice phone interviews. Open https://console.twilio.com/ for your Account SID and Auth Token.'
$sid = (Read-Host 'Account SID (starts with AC)').Trim()
if ($sid -notmatch '^AC[a-fA-F0-9]{32}$') { throw 'Enter the Account SID from your Twilio dashboard.' }
$secret = Read-Host 'Auth Token (input is hidden)' -AsSecureString
$token = [Net.NetworkCredential]::new('', $secret).Password.Trim()
$auth = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("${sid}:$token"))
$accountPath = "/2010-04-01/Accounts/$sid/IncomingPhoneNumbers.json"
$next = "${accountPath}?PageSize=100"
$numbers = @()
do {
    $page = Invoke-RestMethod -Uri ("https://api.twilio.com" + $next) -Headers @{Authorization="Basic $auth"} -TimeoutSec 20
    $numbers += @($page.incoming_phone_numbers | Where-Object { $_.capabilities.voice } | ForEach-Object phone_number)
    $next = $page.next_page_uri
    if ($next -and !$next.StartsWith("${accountPath}?")) { throw 'Unexpected Twilio pagination URL.' }
} while ($next)
if (!$numbers.Count) { throw 'This Twilio account has no voice-enabled number. Open Twilio Console > Phone Numbers, activate a voice number, then run setup again.' }
$caller = $numbers[0]
if ($numbers.Count -gt 1) {
    for ($i = 0; $i -lt $numbers.Count; $i++) { Write-Host "$($i + 1). $($numbers[$i])" }
    $choice = [int](Read-Host 'Choose the caller number by its list number')
    if ($choice -lt 1 -or $choice -gt $numbers.Count) { throw 'Invalid selection.' }
    $caller = $numbers[$choice - 1]
}

$server = Get-ListenerOwner 5001
if ($server) {
    $known = if (Test-Path -LiteralPath $ownerFile) { Get-Content -Raw -LiteralPath $ownerFile | ConvertFrom-Json }
    if ($server.Id -ne $known.id -or $server.StartTime.ToUniversalTime().Ticks.ToString() -ne $known.started) {
        throw 'Close the existing server on port 5001 and run setup again. Its process could not be identified as this project.'
    }
}
$gateway = Get-ListenerOwner 5002
if ($gateway) {
    $knownGateway = if (Test-Path -LiteralPath $gatewayFile) { Get-Content -Raw -LiteralPath $gatewayFile | ConvertFrom-Json }
    if ($gateway.Id -ne $knownGateway.id -or $gateway.StartTime.ToUniversalTime().Ticks.ToString() -ne $knownGateway.started) {
        throw 'Port 5002 is occupied by another process. Close it before connecting a tunnel.'
    }
} else {
    $gateway = Start-Process $nodeExe -ArgumentList 'backend/phone-callbacks.cjs' -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru
    @{ id = $gateway.Id; started = $gateway.StartTime.ToUniversalTime().Ticks.ToString() } |
        ConvertTo-Json | Set-Content -LiteralPath $gatewayFile
}
# Confirm the target acts as the isolated gateway before creating the tunnel.
function Get-HttpStatus($url, $method) {
    $options = @{}
    if ($method -eq 'Post') { $options.Body = @{CallStatus='completed'} }
    try { (Invoke-WebRequest -UseBasicParsing -Uri $url -Method $method -TimeoutSec 5 @options).StatusCode }
    catch { if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 } }
}
$statusPath = '/api/phone/' + [guid]::NewGuid().ToString('N').Substring(0, 24) + '/status'
for ($i = 0; $i -lt 20 -and (Get-HttpStatus "$callbackBase/" Get) -eq 0; $i++) { Start-Sleep -Milliseconds 300 }
if ((Get-ListenerOwner 5002).Id -ne $gateway.Id -or (Get-HttpStatus "$callbackBase/" Get) -ne 404 -or (Get-HttpStatus "$callbackBase/api/health" Get) -ne 404) {
    throw 'Port 5002 is not the isolated callback service.'
}
if ($server -and (Get-HttpStatus "$callbackBase$statusPath" Post) -ne 403) { throw 'Callback signature check failed.' }

$tunnelCmd = Get-Command cloudflared.exe -ErrorAction SilentlyContinue
$work = Join-Path $env:LOCALAPPDATA 'HireVoice'
[IO.Directory]::CreateDirectory($work) | Out-Null
if ($tunnelCmd) { $tunnelExe = $tunnelCmd.Source }
else {
    Write-Host 'Preparing the official Cloudflare Tunnel client...'
    $release = Invoke-RestMethod 'https://api.github.com/repos/cloudflare/cloudflared/releases/latest' -TimeoutSec 25
    $asset = $release.assets | Where-Object name -eq 'cloudflared-windows-amd64.exe' | Select-Object -First 1
    if ($asset.digest -notmatch '^sha256:[0-9a-f]{64}$') { throw 'The download has no published SHA-256 digest.' }
    $tunnelExe = Join-Path $work ('cloudflared-' + $asset.digest.Substring(7) + '.exe')
    if (!(Test-Path -LiteralPath $tunnelExe) -or (Get-FileHash $tunnelExe).Hash -ne $asset.digest.Substring(7)) {
        $download = Join-Path $work ([guid]::NewGuid().ToString() + '.download')
        Invoke-WebRequest -UseBasicParsing $asset.browser_download_url -OutFile $download -TimeoutSec 180
        if ((Get-FileHash $download).Hash -ne $asset.digest.Substring(7)) { throw 'Cloudflare download checksum mismatch.' }
        Move-Item -LiteralPath $download -Destination $tunnelExe -Force
    }
}
$log = Join-Path $work ("tunnel-" + [guid]::NewGuid() + ".log")
$tunnel = Start-Process $tunnelExe -ArgumentList 'tunnel','--url',$callbackBase -WindowStyle Hidden -RedirectStandardError $log -PassThru
$ready = $false
$tunnelReachable = $false
$oldStopped = $false
try {
    for ($i = 0; $i -lt 80; $i++) {
        if ($tunnel.HasExited) { throw "Cloudflare Tunnel exited. See $log" }
        $output = Get-Content -Raw -LiteralPath $log -ErrorAction SilentlyContinue
        if ($output -match 'https://[a-z0-9-]+\.trycloudflare\.com\b') {
            $origin = $Matches[0]
            if ((Get-HttpStatus "$origin/api/health" Get) -eq 404 -and
                (!$server -or (Get-HttpStatus "$origin$statusPath" Post) -eq 403)) { $tunnelReachable = $true; break }
        }
        Start-Sleep -Milliseconds 750
    }
    if (!$tunnelReachable) { throw 'The public callback tunnel did not become reachable.' }
    $env:TWILIO_ACCOUNT_SID = $sid
    $env:TWILIO_AUTH_TOKEN = $token
    $env:TWILIO_FROM_NUMBER = $caller
    $env:PUBLIC_BASE_URL = $origin
    $env:PORT = '5001'
    $env:AUTO_CALL = 'false'
    if ($server) { $server.Kill(); $server.WaitForExit(); $oldStopped = $true }
    $health = Start-HireVoice
    if ($health.phone -ne 'ready') { throw 'HireVoice did not load the phone settings.' }
    $signature = [Security.Cryptography.HMACSHA1]::new([Text.Encoding]::UTF8.GetBytes($token))
    $probeSid = 'CA' + [guid]::NewGuid().ToString('N')
    try { $signed = [Convert]::ToBase64String($signature.ComputeHash([Text.Encoding]::UTF8.GetBytes("$origin${statusPath}CallSid$probeSid"))) }
    finally { $signature.Dispose() }
    $response = Invoke-WebRequest -UseBasicParsing "$origin$statusPath" -Method Post -ContentType 'application/x-www-form-urlencoded' -Body @{CallSid=$probeSid} -Headers @{'X-Twilio-Signature'=$signed} -TimeoutSec 15
    if ($response.StatusCode -ne 204) { throw 'The signed public callback failed.' }
    $ready = $true
    Write-Host "Phone calling is connected with $caller. Open http://localhost:5001 and use Interviews > Call candidate."
    Write-Host 'The backend and tunnel continue in the background. Run this setup again after a reboot.'
} finally {
    if (!$ready) {
        if (!$tunnel.HasExited) { $tunnel.Kill() }
        if ($oldStopped -or $health.phone -eq 'ready') {
            $replacement = Get-ListenerOwner 5001
            $saved = Get-Content -Raw -LiteralPath $ownerFile | ConvertFrom-Json
            if ($replacement -and $replacement.Id -eq $saved.id -and $replacement.StartTime.ToUniversalTime().Ticks.ToString() -eq $saved.started) {
                $replacement.Kill()
                $replacement.WaitForExit()
            }
            if (!(Get-ListenerOwner 5001)) {
                foreach ($key in 'TWILIO_ACCOUNT_SID','TWILIO_AUTH_TOKEN','TWILIO_FROM_NUMBER','PUBLIC_BASE_URL') {
                    [Environment]::SetEnvironmentVariable($key, $null, 'Process')
                }
                Start-HireVoice | Out-Null
            }
        }
    }
}
