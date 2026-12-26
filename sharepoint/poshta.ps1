<#
Пуска се веднъж, след nastroy.ps1, от администратор на Exchange. Може да се повтори.
Дава на приложението право да праща само от кутията на id. Ако я няма, прави споделена, която не иска лиценз.
Промяната влиза в сила до 2 часа.
#>
param([string]$Kutiya = 'no-reply@buladmin.eu')
$ErrorActionPreference = 'Stop'
$k = @{}
foreach ($red in [IO.File]::ReadAllLines((Join-Path (Split-Path $PSScriptRoot -Parent) '.dev.vars'))) { if ($red -match '^\s*([A-Z_]+)\s*=\s*"?([^"]*)"?\s*$') { $k[$Matches[1]] = $Matches[2] } }
if (-not $k.SP_KLIENT -or -not $k.SP_OBEKT) { throw 'Първо пуснете sharepoint\nastroy.ps1.' }
if (-not (Get-Command Connect-ExchangeOnline -ErrorAction SilentlyContinue)) { throw 'Липсва модул. Пуснете: Install-Module ExchangeOnlineManagement -Scope CurrentUser' }
$IME = 'БУЛАДМИН id, данни'; $OBHVAT = 'БУЛАДМИН id, кутия'; $ROLYA = 'Application Mail.Send'; $obekt = $k.SP_OBEKT

Connect-ExchangeOnline -ShowBanner:$false -DisableWAM # входът е в браузъра
try {
  $vrazka = Get-ConnectionInformation | Select-Object -First 1
  if ("$($vrazka.TenantID)" -ne $k.SP_TENANT) { throw 'Влезли сте в друга организация. Нищо не е променено.' }
  Write-Host "Влезли сте като: $($vrazka.UserPrincipalName)"

  $ima = Get-Recipient -Identity $Kutiya -ErrorAction SilentlyContinue
  if ($ima -and ($ima.RecipientTypeDetails -notin 'SharedMailbox', 'UserMailbox' -or "$($ima.PrimarySmtpAddress)" -ne $Kutiya)) { throw "Адресът $Kutiya не е отделна кутия, а е на $($ima.DisplayName) ($($ima.RecipientTypeDetails)). Нищо не е променено. Изберете друг с -Kutiya и го сменете и в cloudflare.config.ts." }
  if ($ima) { Write-Host "Ползва се кутията $Kutiya, $($ima.DisplayName) ($($ima.RecipientTypeDetails))." }
  else {
    $null = New-Mailbox -Shared -Name 'buladmin-id-no-reply' -DisplayName 'БУЛАДМИН' -Alias 'buladmin-id-no-reply' -PrimarySmtpAddress $Kutiya
    Write-Host "Създадена е споделената кутия $Kutiya."
  }
  $kutiyata = $null
  for ($i = 1; -not $kutiyata; $i++) { $kutiyata = Get-Mailbox -Identity $Kutiya -ErrorAction SilentlyContinue; if (-not $kutiyata) { if ($i -ge 12) { throw 'Кутията още се създава. Пуснете скрипта пак след малко.' }; Start-Sleep 5 } }

  if (-not (Get-ServicePrincipal -Identity $obekt -ErrorAction SilentlyContinue)) { $null = New-ServicePrincipal -AppId $k.SP_KLIENT -ObjectId $obekt -DisplayName $IME }
  $filtar = "ExchangeGuid -eq '$($kutiyata.ExchangeGuid)'"
  if (Get-ManagementScope -Identity $OBHVAT -ErrorAction SilentlyContinue) { Set-ManagementScope -Identity $OBHVAT -RecipientRestrictionFilter $filtar } else { $null = New-ManagementScope -Name $OBHVAT -RecipientRestrictionFilter $filtar }
  $dadeni = @(Test-ServicePrincipalAuthorization -Identity $obekt -Resource $Kutiya)
  if (-not ($dadeni | Where-Object { $_.RoleName -eq $ROLYA })) { $null = New-ManagementRoleAssignment -App $obekt -Role $ROLYA -CustomResourceScope $OBHVAT }

  # Проверка: правото е за тази кутия и за никоя друга.
  $dadeni = @(Test-ServicePrincipalAuthorization -Identity $obekt -Resource $Kutiya)
  if (-not ($dadeni | Where-Object { $_.RoleName -eq $ROLYA -and "$($_.InScope)" -eq 'True' })) { throw 'Правото не важи за кутията.' }
  $druga = Get-Mailbox -ResultSize 5 -WarningAction SilentlyContinue | Where-Object { $_.ExchangeGuid -ne $kutiyata.ExchangeGuid } | Select-Object -First 1
  if ($druga -and (Test-ServicePrincipalAuthorization -Identity $obekt -Resource $druga.PrimarySmtpAddress | Where-Object { "$($_.InScope)" -eq 'True' })) { throw 'Правото важи и за чужда кутия. Проверете обхвата в Exchange.' }
  Write-Host "Готово. Приложението може да праща само от $Kutiya."
} finally { Disconnect-ExchangeOnline -Confirm:$false }
