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
    Write-Output 'Voorbeeld. Met -Apply worden de benodigde Google-services ingeschakeld en wordt een beperkte browsersleutel aangevraagd.'
    return
}

$common = @("--project=$ProjectId", '--quiet', '--no-log-http')
$previousLogging = $env:CLOUDSDK_CORE_DISABLE_FILE_LOGGING
try {
    $env:CLOUDSDK_CORE_DISABLE_FILE_LOGGING = 'true'
    $account = @(gcloud auth list --filter=status:ACTIVE '--format=value(account)' --quiet)
    if ($LASTEXITCODE -ne 0 -or $account.Count -ne 1 -or !$account[0]) {
        throw 'Controleer de actieve gcloud-aanmelding.'
    }
    $common += "--account=$($account[0])"
    $billing = gcloud billing projects describe $ProjectId @common '--format=value(billingEnabled)'
    if ($LASTEXITCODE -ne 0 -or $billing -ne 'True') {
        throw 'Facturering ontbreekt of kon niet worden gecontroleerd. Er is niets gewijzigd.'
    }

    gcloud services enable $service apikeys.googleapis.com @common --format=none
    if ($LASTEXITCODE -ne 0) { throw 'Activeren van de Google-services is mislukt.' }

    # Een vaste ID voorkomt dubbele sleutels. Haal de sleutelwaarde nooit op.
    gcloud services api-keys create @common "--key-id=$keyId" --display-name=Somewhere-local `
        "--allowed-referrers=$website" "--api-target=service=$service" --async --format=none *> $null
    if ($LASTEXITCODE -ne 0) {
        throw 'Aanvraag mislukt. Controleer of somewhere-local al bestaat en of je voldoende rechten hebt.'
    }
    Write-Output "Aanvraag ingediend. Controleer de sleutel en beperkingen op https://console.cloud.google.com/apis/credentials?project=$ProjectId"
} finally {
    $env:CLOUDSDK_CORE_DISABLE_FILE_LOGGING = $previousLogging
}
