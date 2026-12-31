param([Parameter(Mandatory=$true)][string]$RootPath)
$ErrorActionPreference = 'Stop'
$spec = ConvertFrom-Json $env:SHOPX_NATIVE_INPUT
$root = $RootPath
$signTool = Get-ChildItem -Path "${env:ProgramFiles(x86)}/Windows Kits/10/bin" -Recurse -Filter signtool.exe | Where-Object { $_.Directory.Name -eq 'x64' } | Sort-Object FullName -Descending | Select-Object -First 1
if (!$signTool) { throw 'Windows SDK SignTool unavailable' }
foreach ($kind in @('candidate','previous')) {
  $file = Join-Path $root "$kind.exe"
  $record = $spec.$kind
  if (('sha256:'+(Get-FileHash -Algorithm SHA256 $file).Hash.ToLowerInvariant()) -ne $record.digest) { throw 'Installer changed' }
  $sig = Get-AuthenticodeSignature -FilePath $file
  if ($sig.Status -ne 'Valid' -or !$sig.TimeStamperCertificate -or !$sig.SignerCertificate) { throw 'Trusted timestamped Authenticode required' }
  if ($sig.SignerCertificate.Subject -match '(?i)disposable|shopx qa|debug|test certificate') { throw 'QA certificate rejected' }
  $fingerprint = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($sig.SignerCertificate.RawData)).ToLowerInvariant()
  if ($fingerprint -ne $spec.signer_sha256) { throw 'Wrong signer certificate' }
  & $signTool.FullName verify /pa /all /tw $file
  if ($LASTEXITCODE -ne 0) { throw 'Windows trust / timestamp validation failed' }
}
