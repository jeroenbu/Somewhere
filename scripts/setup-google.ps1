#requires -Version 7.0
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidatePattern('^[a-z][a-z0-9-]{4,28}[a-z0-9]$')]
    [string] $ProjectId,
    [switch] $Apply
)

$ErrorActionPreference = 'Stop'
$service = 'maps-backend.googleapis.com'
$website = 'http://127.0.0.1:5173/*'
$keyId = 'somewhere-local'
Write-Output "Project $ProjectId | $service | $website | $keyId"
if (-not $Apply) {
    Write-Output 'Dry run. Use -Apply to enable Google services and request a restricted browser key.'
    return
}

$common = @("--project=$ProjectId", '--quiet', '--no-log-http')
$previousLogging = $env:CLOUDSDK_CORE_DISABLE_FILE_LOGGING
try {
    $env:CLOUDSDK_CORE_DISABLE_FILE_LOGGING = 'true'
    $account = @(gcloud auth list --filter=status:ACTIVE '--format=value(account)' --quiet)
    if ($LASTEXITCODE -ne 0 -or $account.Count -ne 1 -or !$account[0]) {
        throw 'Check the active gcloud account.'
    }
    $common += "--account=$($account[0])"
    $billing = gcloud billing projects describe $ProjectId @common '--format=value(billingEnabled)'
    if ($LASTEXITCODE -ne 0 -or $billing -ne 'True') {
        throw 'Billing is missing or could not be checked. Nothing changed.'
    }

    gcloud services enable $service apikeys.googleapis.com @common --format=none
    if ($LASTEXITCODE -ne 0) { throw 'Could not enable Google services.' }

    # Reuse a fixed ID to avoid duplicate keys. Never retrieve key material.
    gcloud services api-keys create @common "--key-id=$keyId" --display-name=Somewhere-local `
        "--allowed-referrers=$website" "--api-target=service=$service" --async --format=none *> $null
    if ($LASTEXITCODE -ne 0) {
        throw 'Request failed. Check permissions and whether somewhere-local already exists.'
    }
    Write-Output "Request submitted. Check the key and its restrictions at https://console.cloud.google.com/apis/credentials?project=$ProjectId"
} finally {
    $env:CLOUDSDK_CORE_DISABLE_FILE_LOGGING = $previousLogging
}
