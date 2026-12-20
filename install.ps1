# OSA Station installer (Windows). Safe to run twice.
# Installs what is missing, signs in to GitHub once, downloads the station,
# starts it now and at every sign-in.

$ErrorActionPreference = 'Stop'
$ProgressPreference    = 'SilentlyContinue'
$Repo   = 'livyer28-cpu/osacad'
$Branch = 'station'

trap {
  Write-Host ""
  Write-Host ("FAILED: " + $_.Exception.Message) -ForegroundColor Red
  Write-Host ("step: line " + $_.InvocationInfo.ScriptLineNumber)
  Write-Host "Paste this line into the chat and it will be fixed."
  exit 1
}

function Say($msg)  { Write-Host "   $msg" }
function Head($msg) { Write-Host ""; Write-Host $msg -ForegroundColor Cyan }
function Have($exe) { return [bool](Get-Command $exe -ErrorAction SilentlyContinue) }
function Refresh-Path {
  $m = [Environment]::GetEnvironmentVariable('Path', 'Machine')
  $u = [Environment]::GetEnvironmentVariable('Path', 'User')
  $env:Path = "$m;$u"
}
function RealPython {
  $c = Get-Command python -ErrorAction SilentlyContinue
  if ($c -and $c.Source -notlike '*WindowsApps*') { return $c.Source }
  $p = Get-Command py -ErrorAction SilentlyContinue
  if ($p) { return $p.Source }
  return $null
}

$found = @()
$added = @()

Head 'OSA Station setup'

if (-not (Have 'winget')) {
  Write-Host 'winget is missing. Open Microsoft Store, update "App Installer", then paste the command again.' -ForegroundColor Yellow
  exit 1
}

# --- Git and GitHub CLI
foreach ($p in @(@{ id = 'Git.Git'; exe = 'git'; name = 'Git' },
                 @{ id = 'GitHub.cli'; exe = 'gh'; name = 'GitHub CLI' })) {
  if (Have $p.exe) { $found += $p.name; continue }
  Say "installing $($p.name) (a few minutes) ..."
  winget install -e --id $p.id --silent --accept-package-agreements --accept-source-agreements --disable-interactivity | Out-Null
  Refresh-Path
  if (-not (Have $p.exe)) { throw "could not install $($p.name)" }
  $added += $p.name
}

# --- Python (the Microsoft Store placeholder does not count)
$py = RealPython
if (-not $py) {
  Say 'installing Python (a few minutes) ...'
  winget install -e --id Python.Python.3.12 --silent --accept-package-agreements --accept-source-agreements --disable-interactivity | Out-Null
  Refresh-Path
  $py = RealPython
  if (-not $py) { throw 'could not install Python' }
  $added += 'Python'
} else {
  $found += 'Python'
}

Say ("found    : " + $(if ($found.Count) { $found -join ', ' } else { 'nothing' }))
Say ("installed: " + $(if ($added.Count) { $added -join ', ' } else { 'nothing new' }))

# --- GitHub sign-in (device flow: one click in the browser, no token typed here)
gh auth status *> $null
if ($LASTEXITCODE -ne 0) {
  Say 'GitHub: sign in once - the browser opens, press Continue then Authorize'
  gh auth login --hostname github.com --git-protocol https --web
  if ($LASTEXITCODE -ne 0) { throw 'GitHub sign-in did not finish' }
} else {
  Say 'GitHub: already signed in'
}
gh auth setup-git *> $null

# --- Where the station lives
$base = if (Test-Path 'D:\') { 'D:\AI\station' } else { Join-Path $env:USERPROFILE 'osa-station' }
if (Test-Path (Join-Path $base '.git')) {
  Say 'updating the station files'
  git -C $base pull --rebase --autostash origin $Branch --quiet
} else {
  Say "installing into $base"
  New-Item -ItemType Directory -Force -Path (Split-Path $base) | Out-Null
  git clone --branch $Branch --single-branch "https://github.com/$Repo.git" $base --quiet
  if ($LASTEXITCODE -ne 0) { throw 'could not download the station files' }
}
git -C $base config user.name  'OSA Station' | Out-Null
git -C $base config user.email 'station@osacad.local' | Out-Null

# --- Launchers
@"
@echo off
title OSA Station
cd /d "%~dp0"
"$py" station.py %*
"@ | Set-Content -Path (Join-Path $base 'station.cmd') -Encoding ASCII

@"
@echo off
cd /d "%~dp0"
"$py" station.py --stop
timeout /t 3 >nul
"@ | Set-Content -Path (Join-Path $base 'stop.cmd') -Encoding ASCII

# --- Start at every sign-in (minimised window, no admin rights needed)
$startup = [Environment]::GetFolderPath('Startup')
@"
@echo off
start "OSA Station" /min "$base\station.cmd"
"@ | Set-Content -Path (Join-Path $startup 'OSA Station.cmd') -Encoding ASCII

# --- Start it now
Start-Process -FilePath (Join-Path $base 'station.cmd') -WindowStyle Minimized

Start-Sleep -Seconds 2
Head 'Station check'
& $py (Join-Path $base 'station.py') --doctor

Head 'Done'
Say "station folder  : $base"
Say 'it is running now, and again at every sign-in, in a minimised window called OSA Station'
Say 'stop everything : Ctrl+Alt+Q, or double-click stop.cmd in that folder'
Say 'action log      : logs\station-<today>.jsonl in that folder'
Say 'jobs / results  : queue\ and results\ in the same folder'
