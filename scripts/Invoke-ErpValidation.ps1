param(
    [ValidateSet("quick", "full")]
    [string]$Mode = "quick",
    [string[]]$TestModule = @()
)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
Push-Location $projectRoot
try {
    $python = if (Test-Path ".\\.venv\\Scripts\\python.exe") { ".\\.venv\\Scripts\\python.exe" } elseif (Test-Path ".\\venv\\Scripts\\python.exe") { ".\\venv\\Scripts\\python.exe" } else { "python" }
    $settings = "app_relatorios.settings.test_sqlite"
    $env:LDAP_AUTH_ENABLED = "False"
    $env:CLIENTES_API_ENABLED = "False"
    $env:CLIENTES_API_AUTO_AUTH_ENABLED = "False"

    function Invoke-Check {
        param([string[]]$Arguments)
        & $python @Arguments
        if ($LASTEXITCODE -ne 0) { throw "Validation command failed with exit code $LASTEXITCODE" }
    }

    Invoke-Check @("manage.py", "check", "--settings=$settings")
    Invoke-Check @("manage.py", "makemigrations", "--check", "--dry-run", "--settings=$settings")
    if ($Mode -eq "full") {
        Invoke-Check @("manage.py", "test", "--settings=$settings", "--noinput")
    } elseif ($TestModule.Count -gt 0) {
        Invoke-Check (@("manage.py", "test", "--settings=$settings") + $TestModule)
    }
    Write-Host "ERP $Mode validation passed."
} finally {
    Pop-Location
}
