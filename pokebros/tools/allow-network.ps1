#Requires -RunAsAdministrator
param(
    [ValidateRange(1, 65535)]
    [int]$Port = 8000,
    [string]$NodePath = (Get-Command node.exe -ErrorAction Stop).Source
)

$ErrorActionPreference = 'Stop'
$appDirectory = Split-Path -Parent $PSScriptRoot
$resultPath = Join-Path $appDirectory 'var/network-access.json'
$ruleName = "Pokebros-HTTP-TCP-$Port"
$displayName = "Pokebros HTTP (TCP $Port)"

try {
    $resolvedNode = (Resolve-Path -LiteralPath $NodePath).Path
    if ([System.IO.Path]::GetFileName($resolvedNode) -ne 'node.exe') {
        throw 'NodePath must point to the node.exe used to run Pokebros.'
    }
    $ruleOptions = @{
        Description = 'Allow connections to the Pokebros Node server on its configured HTTP port.'
        Direction = 'Inbound'
        Action = 'Allow'
        Enabled = 'True'
        Profile = @('Private', 'Public')
        Protocol = 'TCP'
        LocalPort = $Port
        Program = $resolvedNode
        RemoteAddress = 'Any'
    }
    if (Get-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue) {
        Set-NetFirewallRule -Name $ruleName -NewDisplayName $displayName @ruleOptions | Out-Null
    } else {
        New-NetFirewallRule -Name $ruleName -DisplayName $displayName @ruleOptions | Out-Null
    }
    $rule = Get-NetFirewallRule -Name $ruleName
    $portFilter = $rule | Get-NetFirewallPortFilter
    $programFilter = $rule | Get-NetFirewallApplicationFilter
    if ($rule.Enabled -ne 'True' -or $rule.Action -ne 'Allow' -or $rule.Direction -ne 'Inbound' -or
        $portFilter.LocalPort -ne "$Port" -or $portFilter.Protocol -ne 'TCP' -or $programFilter.Program -ne $resolvedNode) {
        throw 'The firewall rule did not match the requested program and TCP port.'
    }
    $result = @{ success = $true; port = $Port; rule = $ruleName; program = $resolvedNode; checkedAt = (Get-Date).ToString('o') }
    New-Item -ItemType Directory -Path (Split-Path -Parent $resultPath) -Force | Out-Null
    $result | ConvertTo-Json | Set-Content -LiteralPath $resultPath -Encoding UTF8
    Write-Output "Pokebros firewall access enabled for TCP $Port."
} catch {
    $result = @{ success = $false; port = $Port; rule = $ruleName; error = $_.Exception.Message; checkedAt = (Get-Date).ToString('o') }
    New-Item -ItemType Directory -Path (Split-Path -Parent $resultPath) -Force | Out-Null
    $result | ConvertTo-Json | Set-Content -LiteralPath $resultPath -Encoding UTF8
    throw
}
