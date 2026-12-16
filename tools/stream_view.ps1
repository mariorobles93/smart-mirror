<#
.SYNOPSIS
  Shows a Claude run as readable, coloured steps: thinking, replies, tool calls and results.
.DESCRIPTION
  Live:   claude -p "..." --output-format stream-json --verbose | .\tools\stream_view.ps1 -LogPath logs\x.jsonl
  Replay: .\tools\stream_view.ps1 -Path logs\x.jsonl        (also reads saved session transcripts)
  Options: -MaxResult <chars> trims tool output (default 400, 0 = hide), -Full shows everything.
#>
param(
    [Parameter(ValueFromPipeline = $true)] [string]$Line,
    [string]$Path,
    [string]$LogPath,
    [int]$MaxResult = 400,
    [switch]$Full
)

begin {
    $utf8 = New-Object System.Text.UTF8Encoding $false
    if ($LogPath) { [IO.File]::WriteAllText($LogPath, "", $utf8) }

    function Get-Short([string]$s, [int]$max) {
        if ($Full -or $max -le 0 -or $s.Length -le $max) { return $s }
        return $s.Substring(0, $max) + " ... (+$($s.Length - $max) chars)"
    }
    function Write-Block([string]$label, [string]$body, [string]$color) {
        $indent = " " * ($label.Length + 1)
        $lines = ($body.TrimEnd() -split "`r?`n")
        Write-Host "$label " -ForegroundColor $color -NoNewline
        Write-Host $lines[0] -ForegroundColor $color
        foreach ($l in ($lines | Select-Object -Skip 1)) { Write-Host "$indent$l" -ForegroundColor $color }
    }
    function Get-ToolSummary($b) {
        $i = $b.input
        switch ($b.name) {
            { $_ -in "Bash", "PowerShell" } { return $i.command }
            { $_ -in "Read", "Write", "Edit", "NotebookEdit" } { return $i.file_path }
            { $_ -in "Grep", "Glob" } { return "$($i.pattern)  $($i.path)" }
            "Agent" { return $i.description }
            default { return Get-Short ($i | ConvertTo-Json -Compress -Depth 6) 200 }
        }
    }
    function Get-ResultText($c) {
        if ($c -is [string]) { return $c }
        return (@($c) | Where-Object { $_.type -eq "text" } | ForEach-Object { $_.text }) -join "`n"
    }
    function Show-Event([string]$raw) {
        if (-not $raw.Trim()) { return }
        try { $e = $raw | ConvertFrom-Json } catch { Write-Host $raw; return }
        switch ($e.type) {
            "system" {
                if ($e.subtype -eq "init") { Write-Host "=== session $($e.session_id)  model $($e.model)" -ForegroundColor DarkCyan }
            }
            "assistant" {
                foreach ($b in @($e.message.content)) {
                    switch ($b.type) {
                        "thinking" {
                            if ($b.thinking) { Write-Block "[think]" $b.thinking "DarkGray" }
                            else { Write-Host "[think] (no summary recorded)" -ForegroundColor DarkGray }
                        }
                        "text" { if ($b.text.Trim()) { Write-Block "[claude]" $b.text "White" } }
                        "tool_use" { Write-Block "[$($b.name)]" (Get-ToolSummary $b) "Cyan" }
                    }
                }
            }
            "user" {
                foreach ($b in @($e.message.content)) {
                    if ($b.type -ne "tool_result" -or $MaxResult -eq 0) { continue }
                    $text = Get-ResultText $b.content
                    if ($b.is_error) { Write-Block "  [error]" (Get-Short $text $MaxResult) "Yellow" }
                    elseif ($text.Trim()) { Write-Block "  [out]" (Get-Short $text $MaxResult) "DarkGray" }
                }
            }
            "result" {
                $color = if ($e.is_error) { "Red" } else { "Green" }
                $secs = [math]::Round($e.duration_ms / 1000)
                $cost = if ($e.total_cost_usd) { ", `${0:N2}" -f $e.total_cost_usd } else { "" }
                Write-Host "=== $($e.subtype): $($e.num_turns) turns, ${secs}s$cost" -ForegroundColor $color
                if ($e.result) { Write-Block "[final]" $e.result $color }
            }
        }
    }

    if ($Path) {
        foreach ($l in [IO.File]::ReadAllLines((Resolve-Path $Path), $utf8)) { Show-Event $l }
    }
}

process {
    if ($null -eq $Line) { return }
    if ($LogPath) { [IO.File]::AppendAllText($LogPath, $Line + "`n", $utf8) }
    Show-Event $Line
}
