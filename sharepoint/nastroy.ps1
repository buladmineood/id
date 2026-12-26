<#
Пуска се веднъж от администратор на Microsoft 365. Може да се повтори: готовото се прескача.
Прави приложението „БУЛАДМИН id, данни“, сайта /sites/id и списъците от spisatsi.json. Приложението има само
Sites.Selected и право да пише единствено в този сайт. До останалите сайтове на организацията няма достъп.
Нов сертификат се прави, ако сегашният изтича до 60 дни или с -Nov.
Ключовете се записват в .dev.vars, който не влиза в репото. Не се показват на екрана.

  Install-Module Microsoft.Graph.Authentication -Scope CurrentUser                # веднъж
  powershell -ExecutionPolicy Bypass -File sharepoint\nastroy.ps1
  ... -Organizatsiya <номер>                                                      без въпрос; друга организация се отказва
  ... -SaytUrl https://....sharepoint.com/sites/...                               сайт, който вече сте направили
#>
param([int]$Mesetsi = 12, [switch]$Nov, [string]$SaytUrl, [string]$Organizatsiya)
. (Join-Path $PSScriptRoot 'obshto.ps1')
$IME = 'БУЛАДМИН id, данни'
$GRAPH_ID = '00000003-0000-0000-c000-000000000000'

$org = Connect-Organizatsiya @('Application.ReadWrite.All', 'AppRoleAssignment.ReadWrite.All', 'Organization.Read.All', 'Sites.FullControl.All') $Organizatsiya
$akaunt = $org.Akaunt
$k = Read-Klyuchove
if ($k.SP_TENANT -and $k.SP_TENANT -ne $org.id) { throw 'В .dev.vars е записана друга организация. Нищо не е променено.' }

# ---- приложението
$graph = (Invoke-Graf GET "v1.0/servicePrincipals?`$filter=appId eq '$GRAPH_ID'&`$select=id,appRoles").value[0]
$pravo = $graph.appRoles | Where-Object { $_.value -eq 'Sites.Selected' }
if (-not $pravo) { throw 'Microsoft Graph не предлага правото Sites.Selected.' }
$app = (Invoke-Graf GET "v1.0/applications?`$filter=displayName eq '$([Uri]::EscapeDataString($IME))'").value | Select-Object -First 1
if (-not $app) {
  $app = Invoke-Graf POST 'v1.0/applications' @{ displayName = $IME; signInAudience = 'AzureADMyOrg'; requiredResourceAccess = @(@{ resourceAppId = $GRAPH_ID; resourceAccess = @(@{ id = $pravo.id; type = 'Role' }) }) }
  Write-Host "Създадено е приложението $IME."
}
$sp = (Invoke-Graf GET "v1.0/servicePrincipals?`$filter=appId eq '$($app.appId)'").value | Select-Object -First 1
if (-not $sp) { $sp = Invoke-Pak { Invoke-Graf POST 'v1.0/servicePrincipals' @{ appId = $app.appId } } }
if (-not ((Invoke-Graf GET "v1.0/servicePrincipals/$($sp.id)/appRoleAssignments").value | Where-Object { $_.appRoleId -eq $pravo.id })) {
  $null = Invoke-Pak { Invoke-Graf POST "v1.0/servicePrincipals/$($sp.id)/appRoleAssignments" @{ principalId = $sp.id; resourceId = $graph.id; appRoleId = $pravo.id } }
}
if ($Nov -or -not $k.SP_KLYUCH -or $k.SP_KLIENT -ne $app.appId -or -not (Test-Sertifikat $app.id)) {
  $kray = (Get-Date).ToUniversalTime().AddMonths($Mesetsi)
  $sert = New-Sertifikat $kray
  Invoke-Pak { Add-Sertifikat $app.id $sert }
  $k['SP_KLYUCH'] = $sert.Lichen; $k['SP_SERTIFIKAT'] = $sert.Otpechatak
  Write-Host "Нов сертификат до $($kray.ToString('dd.MM.yyyy'))."
}

# ---- сайтът
$domeyn = (Invoke-Graf GET 'v1.0/sites/root?$select=siteCollection').siteCollection.hostname
if (-not $SaytUrl) { $SaytUrl = "https://$domeyn/sites/id" }
$u = [Uri]$SaytUrl
if ($u.Host -ne $domeyn) { throw "Сайтът трябва да е в $domeyn." }
function Find-Sayt {
  try { Invoke-Graf GET "v1.0/sites/$($u.Host):$($u.AbsolutePath.TrimEnd('/'))?`$select=id,webUrl" }
  catch { if ("$_ $($_.ErrorDetails)" -match '404|NotFound|itemNotFound') { $null } else { throw } }
}
$sayt = Find-Sayt
if (-not $sayt) {
  Write-Host "Създава се $SaytUrl"
  try {
    $null = Invoke-Graf POST 'beta/sites' @{ name = 'БУЛАДМИН id'; webUrl = $SaytUrl; locale = 'bg-BG'; template = 'sts'; shareByEmailEnabled = $false; description = 'Профилите на id.buladmin.eu. Водят се от id, не ги променяйте на ръка.'; ownerIdentityToResolve = @{ email = $akaunt } }
  } catch { throw "Сайтът не беше създаден: $_. Направете го ръчно от центъра за администриране на SharePoint (екипен сайт без група) и пуснете скрипта пак с -SaytUrl." }
  for ($i = 0; -not $sayt; $i++) { if ($i -ge 36) { throw 'Сайтът още се създава. Пуснете скрипта пак след няколко минути.' }; Start-Sleep 5; $sayt = Find-Sayt }
}

# ---- списъците
$opis = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'spisatsi.json')) | ConvertFrom-Json
$ima = @((Invoke-Graf GET "v1.0/sites/$($sayt.id)/lists?`$select=id,displayName&`$top=200").value | ForEach-Object { $_.displayName })
foreach ($s in $opis.spisatsi) {
  if ($ima -contains $s.ime) { continue }
  $koloni = @(@{ name = $opis.klyuch.name; displayName = $opis.klyuch.ime; text = @{}; indexed = $true; enforceUniqueValues = $true; required = $true }) + @(foreach ($c in $s.koloni) {
    $x = @{ name = $c[0]; displayName = $c[1]; $c[2] = @{} }
    if ($c[2] -eq 'dateTime') { $x.dateTime = @{ format = 'dateTime' } }
    if ($c.Count -gt 3) { $x.indexed = $true }
    $x
  })
  $null = Invoke-Graf POST "v1.0/sites/$($sayt.id)/lists" @{ displayName = $s.ime; list = @{ template = 'genericList' }; columns = $koloni }
  Write-Host "  списък: $($s.ime)"
}

# ---- правото на приложението, само за този сайт
if (-not ((Invoke-Graf GET "v1.0/sites/$($sayt.id)/permissions").value | Where-Object { (ConvertTo-Json $_ -Depth 10) -match [regex]::Escape($app.appId) })) {
  $null = Invoke-Pak { Invoke-Graf POST "v1.0/sites/$($sayt.id)/permissions" @{ roles = @('write'); grantedToIdentities = @(@{ application = @{ id = $app.appId; displayName = $IME } }) } }
  Write-Host 'Приложението има право да пише само в този сайт.'
}

$k['SP_TENANT'] = $org.id; $k['SP_KLIENT'] = $app.appId; $k['SP_SAYT'] = $sayt.id
$k['SP_OBEKT'] = $sp.id # ползва го само poshta.ps1
Save-Klyuchove $k
Write-Host "Готово: $($sayt.webUrl)"
Write-Host 'Ключовете са в .dev.vars. Проверете кой има достъп до сайта: списъците съдържат имена и имейли.'
