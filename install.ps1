# OSA Station installer (Windows). Safe to run twice.
# Installs what is missing, signs in to GitHub once, downloads the station,
# starts it now and at every sign-in.

$ErrorActionPreference = 'Stop'
$ProgressPreference    = 'SilentlyContinue'
$Repo   = 'livyer28-cpu/osacad'
$Branch = 'station'

function Say($msg)  { Write-Host "   $msg" }
function Head($msg) { Write-Host ""; Write-Host $msg -ForegroundColor Cyan }
function Have($exe) { return [bool](Get-Command $exe -ErrorAction SilentlyContinue) }
function Refresh-Path {
  $m = [Environment]::GetEnvironmentVariable('Path', 'Machine')
  $u = [Environment]::GetEnvironmentVariable('Path', 'User')
  $env:Path = "$m;$u"
}

$found = @()
$added = @()

Head 'OSA Station setup'

if (-not (Have 'winget')) {
  Write-Host 'winget is missing. Open Microsoft Store, update "App Installer", then paste the command again.' -ForegroundColor Yellow
  exit 1
}

$need = @(
  @{ id = 'Git.Git';            exe = 'git';    name = 'Git' },
  @{ id = 'Python.Python.3.12'; exe = 'python'; name = 'Python' },
  @{ id = 'GitHub.cli';         exe = 'gh';     name = 'GitHub CLI' }
)

foreach ($p in $need) {
  if (Have $p.exe) { $found += $p.name; continue }
  Say "installing $($p.name) (a few minutes) ..."
  winget install -e --id $p.id --silent --accept-package-agreements --accept-source-agreements --disable-interactivity | Out-Null
  Refresh-Path
  if (-not (Have $p.exe)) { throw "could not install $($p.name)" }
  $added += $p.name
}

Say ("found    : " + $(if ($found.Count) { $found -join ', ' } else { 'nothing' }))
Say ("installed: " + $(if ($added.Count) { $added -join ', ' } else { 'nothing new' }))

# --- GitHub sign-in (device flow: one click in the browser, no token typed here)
gh auth status *> $null
if ($LASTEXITCODE -ne 0) {
  Say 'GitHub: sign in once - the browser opens, press Continue and Authorize'
  gh auth login --hostname github.com --git-protocol https --web
  if ($LASTEXITCODE -ne 0) { throw 'GitHub sign-in did not finish' }
} else {
  Say 'GitHub: already signed in'
}
gh auth setup-git *> $null

# --- Python that actually runs (the Store stub is not enough)
$pyCmd = 'python'
& $pyCmd -V *> $null
if ($LASTEXITCODE -ne 0) {
  if (Have 'py') { $pyCmd = 'py -3' } else { throw 'python is not usable' }
}

# --- Where the station lives
$base = if (Test-Path 'D:\') { 'D:\AI\station' } else { Join-Path $env:USERPROFILE 'osa-station' }
if (Test-Path (Join-Path $base '.git')) {
  Say 'updating the station files'
  git -C $base fetch origin $Branch --quiet
  git -C $base reset --hard "origin/$Branch" --quiet
} else {
  Say "installing into $base"
  New-Item -ItemType Directory -Force -Path (Split-Path $base) | Out-Null
  git clone --branch $Branch --single-branch "https://github.com/$Repo.git" $base --quiet
  if ($LASTEXITCODE -ne 0) { throw 'could not download the station files' }
}

# --- Git identity for the station's own commits
git -C $base config user.name  'OSA Station' | Out-Null
git -C $base config user.email 'station@osacad.local' | Out-Null

# --- Launchers
@"
@echo off
title OSA Station
cd /d "%~dp0"
$pyCmd station.py %*
"@ | Set-Content -Path (Join-Path $base 'station.cmd') -Encoding ASCII

@"
@echo off
cd /d "%~dp0"
$pyCmd station.py --stop
timeout /t 3 >nul
"@ | Set-Content -Path (Join-Path $base 'stop.cmd') -Encoding ASCII

# --- Start at every sign-in (minimised window, no admin rights needed)
$startup = [Environment]::GetFolderPath('Startup')
$auto = Join-Path $startup 'OSA Station.cmd'
@"
@echo off
start "OSA Station" /min "$base\station.cmd"
"@ | Set-Content -Path $auto -Encoding ASCII

# --- Start it now
Start-Process -FilePath (Join-Path $base 'station.cmd') -WindowStyle Minimized

Start-Sleep -Seconds 2
Head 'Station check'
& $pyCmd (Join-Path $base 'station.py') --doctor

Head 'Done'
Say "station folder : $base"
Say 'it runs now and at every sign-in, in a minimised window called OSA Station'
Say 'stop everything: press Ctrl+Alt+Q, or double-click stop.cmd in that folder'
Say 'your log      : logs\station-<today>.jsonl inside that folder'
Say 'jobs and results: queue\ and results\ in the same folder'
