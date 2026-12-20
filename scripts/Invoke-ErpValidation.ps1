param(
    [ValidateSet("quick", "full")]
    [string]$Mode = "quick"
)

$ErrorActionPreference = "Stop"
$python = if (Test-Path ".\\venv\\Scripts\\python.exe") { ".\\venv\\Scripts\\python.exe" } elseif (Test-Path ".\\.venv\\Scripts\\python.exe") { ".\\.venv\\Scripts\\python.exe" } else { "python" }
$settings = "app_relatorios.settings.test_sqlite"
$env:LDAP_AUTH_ENABLED = "False"
$env:DJANGO_SETTINGS_MODULE = $settings

function Invoke-Check {
    param([string[]]$Arguments)
    & $python @Arguments
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Invoke-Check @("manage.py", "check", "--settings=$settings")
Invoke-Check @("manage.py", "makemigrations", "--check", "--dry-run", "--settings=$settings")

if ($Mode -eq "full") {
    Invoke-Check @("manage.py", "test", "--settings=$settings", "--noinput")
} else {
    Write-Host "Quick validation passed. Add the focused Django test module or modules relevant to your changes when invoking manage.py test."
}