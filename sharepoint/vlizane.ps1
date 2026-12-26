<#
Пуска се веднъж, след nastroy.ps1, от администратор на Microsoft 365. Може да се повтори.
Създава приложението „БУЛАДМИН“, през което хората влизат в id с профила си в Microsoft, служебен или личен.
То няма право да чете нищо: получава само името и имейла на човека, който влиза.

  powershell -ExecutionPolicy Bypass -File sharepoint\vlizane.ps1
#>
param([int]$Mesetsi = 12, [string]$Adres = 'https://id.buladmin.eu', [switch]$Nov, [string]$Organizatsiya)
. (Join-Path $PSScriptRoot 'obshto.ps1')
$org = Connect-Organizatsiya @('Application.ReadWrite.All', 'Organization.Read.All') $Organizatsiya
$k = Read-Klyuchove
if ($k.SP_TENANT -ne $org.id) { throw 'Първо пуснете sharepoint\nastroy.ps1 в същата организация.' }

$IME = 'БУЛАДМИН' # това име вижда човекът на екрана на Microsoft
$danni = @{
  displayName = $IME; signInAudience = 'AzureADandPersonalMicrosoftAccount'
  api = @{ requestedAccessTokenVersion = 2 }
  web = @{ homePageUrl = $Adres; redirectUris = @("$Adres/api/oauth/microsoft/obratno", 'http://localhost:8790/api/oauth/microsoft/obratno') }
}
# Познава се по адреса за връщане, а не само по името: друго приложение „БУЛАДМИН“ не се пипа.
$app = (Invoke-Graf GET "v1.0/applications?`$filter=displayName eq '$([Uri]::EscapeDataString($IME))'").value | Where-Object { @($_.web.redirectUris) -contains $danni.web.redirectUris[0] } | Select-Object -First 1
if ($app) { $null = Invoke-Graf PATCH "v1.0/applications/$($app.id)" $danni } else { $app = Invoke-Graf POST 'v1.0/applications' $danni; Write-Host "Създадено е приложението $IME." }

# Знакът, че имейлът е на проверен домейн. Без него id праща връзка по имейл при първото влизане.
try { Invoke-Pak { $null = Invoke-Graf PATCH "v1.0/applications/$($app.id)" @{ optionalClaims = @{ idToken = @(@{ name = 'email' }, @{ name = 'xms_edov' }) } } } } catch { Write-Host 'Знакът за проверен домейн не е приет. Служебните профили ще потвърждават имейла си с връзка веднъж.' }

if ($Nov -or -not $k.MS_KLYUCH -or $k.MS_KLIENT -ne $app.appId -or -not (Test-Sertifikat $app.id)) {
  $kray = (Get-Date).ToUniversalTime().AddMonths($Mesetsi)
  $sert = New-Sertifikat $kray
  Invoke-Pak { Add-Sertifikat $app.id $sert }
  $k['MS_KLIENT'] = $app.appId; $k['MS_KLYUCH'] = $sert.Lichen; $k['MS_SERTIFIKAT'] = $sert.Otpechatak
  Save-Klyuchove $k
  Write-Host "Нов сертификат до $($kray.ToString('dd.MM.yyyy'))."
}
Write-Host 'Готово. Ключовете са в .dev.vars.'
