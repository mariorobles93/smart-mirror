<#
.SYNOPSIS
  Works the backlog one story at a time, each in a fresh headless Claude run.
.DESCRIPTION
  Loops: pick the next ready story -> run Claude in "autonomous mode" (see AGENTS.md) -> check it
  committed and left a clean tree -> repeat. Stops when nothing is ready, a run fails, a run leaves
  uncommitted changes or makes no commit, or -MaxStories is reached.
  Run it on a branch, e.g. auto/backlog, and review the commits before merging.
.EXAMPLE
  .\tools\auto_backlog.ps1 -MaxStories 3
.EXAMPLE
  .\tools\auto_backlog.ps1 -DryRun
#>
param(
    [int]$MaxStories = 10,
    [string]$Model = "",
    [string]$ClaudePath = "",
    [int]$MaxResult = 400,
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
New-Item -ItemType Directory -Force "logs" | Out-Null

# Find the Claude CLI: -ClaudePath, then PATH, then the standalone install, then the newest copy
# bundled with the Claude desktop app (its folder name changes with every update).
function Find-Claude {
    if ($ClaudePath) { return $ClaudePath }
    $cmd = Get-Command claude -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $standalone = Join-Path $env:USERPROFILE ".local\bin\claude.exe"
    if (Test-Path $standalone) { return $standalone }
    $bundled = Get-ChildItem (Join-Path $env:LOCALAPPDATA "Claude-Data") -Recurse -Filter claude.exe -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -match "\\claude-code\\" } |
        Sort-Object { try { [version]$_.Directory.Parent.Name } catch { [version]"0.0" } }, LastWriteTime |
        Select-Object -Last 1
    if ($bundled) { return $bundled.FullName }
    return $null
}
$claude = Find-Claude
if (-not $claude) {
    Write-Warning "Claude CLI not found. Install it, or pass -ClaudePath <path to claude.exe>."
    exit 1
}
Write-Host "Using Claude CLI: $claude"

function Test-TreeClean { -not (git status --porcelain) }

$branch = git rev-parse --abbrev-ref HEAD
if ($branch -eq "main" -and -not $DryRun) {
    Write-Warning "You're on main. Create a branch first: git switch -c auto/backlog"
    exit 1
}
if (-not (Test-TreeClean) -and -not $DryRun) {
    Write-Warning "Working tree has uncommitted changes. Commit or stash them first."
    git status --short
    exit 1
}

for ($i = 1; $i -le $MaxStories; $i++) {
    $next = python tools/next_story.py . | Select-Object -First 1
    if (-not $next -or $next -match "nothing ready") {
        Write-Host "Nothing ready. Done after $($i - 1) run(s)."
        break
    }
    $id = ($next -split "\s+")[0]
    Write-Host "[$i/$MaxStories] $next"
    if ($DryRun) { break }

    $before = git rev-parse HEAD
    $log = "logs/auto-$id-$(Get-Date -Format yyyyMMdd-HHmmss).jsonl"
    $prompt = "Autonomous mode (see AGENTS.md). Work story $id end to end, commit it (or mark it blocked and commit that), then exit."
    $cliArgs = @("-p", $prompt, "--permission-mode", "acceptEdits", "--output-format", "stream-json", "--verbose", "--thinking-display", "summarized")
    if ($Model) { $cliArgs += @("--model", $Model) }

    # Stream every step live (thinking, tool calls, results) and keep the raw stream in $log.
    # Replay later with: .\tools\stream_view.ps1 -Path <log>
    [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
    & $claude @cliArgs | & (Join-Path $PSScriptRoot "stream_view.ps1") -LogPath $log -MaxResult $MaxResult
    if ($LASTEXITCODE -ne 0) { Write-Warning "Claude exited with $LASTEXITCODE on $id. See $log"; exit 1 }
    if (-not (Test-TreeClean)) { Write-Warning "$id left uncommitted changes. See $log"; git status --short; exit 1 }
    if ((git rev-parse HEAD) -eq $before) { Write-Warning "$id made no commit. See $log"; exit 1 }

    git log -1 --oneline
}
