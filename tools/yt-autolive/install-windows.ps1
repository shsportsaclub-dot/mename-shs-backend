# Scoring Heroes YouTube auto-streamer on a Windows computer (needs Docker Desktop running).
# Run in PowerShell:
#   irm https://raw.githubusercontent.com/shsportsaclub-dot/mename-shs-backend/main/tools/yt-autolive/install-windows.ps1 | iex
# It asks for the streamer secret (YT_STREAMER_SECRET from Render) once, builds the streamer and keeps it running:
# it starts again by itself when Docker Desktop starts. When the always-on cloud server starts streaming, this computer
# stops by itself and hands over (it starts again only if the cloud server goes away). Live matches are listed on YouTube and streamed at match time.
$ErrorActionPreference = 'Stop'
Write-Host "`n=== Scoring Heroes auto-streamer setup ===`n" -ForegroundColor Cyan
try { docker version --format '{{.Server.Version}}' | Out-Null } catch {
  Write-Host "Docker Desktop is not running. Open Docker Desktop, wait until it says 'Engine running', then run this again." -ForegroundColor Red; return }
$secret = Read-Host "Paste the streamer secret (YT_STREAMER_SECRET from Render) and press Enter"
$secret = $secret.Trim()
if ($secret.Length -lt 8) { Write-Host "That does not look like the secret. Nothing was changed." -ForegroundColor Red; return }
$max = Read-Host "How many matches at the same time? (1 for a normal computer, 2 for a strong one) [1]"
if (-not $max) { $max = '1' }
Write-Host "`nBuilding the streamer (first time takes 5-15 minutes)..." -ForegroundColor Yellow
docker build -t sh-autolive "https://github.com/shsportsaclub-dot/mename-shs-backend.git#main:tools/yt-autolive"
if ($LASTEXITCODE -ne 0) { Write-Host "Build failed. Send a photo of this window." -ForegroundColor Red; return }
docker rm -f sh-autolive 2>$null | Out-Null
docker run -d --name sh-autolive --restart unless-stopped --shm-size=2g -e YT_STREAMER_SECRET="$secret" -e MAX_STREAMS="$max" -e FORMAT=h -e STREAMER_WHO=pc sh-autolive | Out-Null
if ($LASTEXITCODE -ne 0) { Write-Host "Could not start the streamer. Send a photo of this window." -ForegroundColor Red; return }
# keep the computer awake while it is plugged in (the screen may still turn off)
try { powercfg /change standby-timeout-ac 0; powercfg /change hibernate-timeout-ac 0 } catch {}
Write-Host "`nDONE. The Scoring Heroes streamer is running." -ForegroundColor Green
Write-Host "Keep this computer on and connected to the internet. Docker Desktop must be running (it starts with Windows)."
Write-Host "See what it is doing:  docker logs -f sh-autolive"
Start-Sleep 20
docker logs --tail 15 sh-autolive
