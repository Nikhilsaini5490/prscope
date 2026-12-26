param(
  [Parameter(Mandatory)][ValidatePattern('^https://github\.com/[a-zA-Z0-9-]+/[\w.-]+/pull/[1-9][0-9]*/?$')][string]$Url,
  [ValidatePattern('^[a-zA-Z0-9_][a-zA-Z0-9_./-]*$')][string]$Module
)
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
  $meta = gh pr view $Url --json baseRefOid,headRefOid
  if ($LASTEXITCODE) { throw 'Check gh auth login and your GitHub access.' }
  $pr = $meta | ConvertFrom-Json
  $parts = ([uri]$Url).AbsolutePath.Trim('/').Split('/')
  $repo = 'https://github.com/'+$parts[0]+'/'+$parts[1]+'.git'
  $dir = Join-Path ([IO.Path]::GetTempPath()) ('prscope-'+[guid]::NewGuid())
  git init --bare -q $dir
  if ($LASTEXITCODE) { throw 'Could not create temporary repository.' }
  try {
    git -C $dir -c credential.helper= -c 'credential.helper=!gh auth git-credential' fetch --no-tags --quiet $repo $pr.baseRefOid "refs/pull/$($parts[3])/head:refs/heads/review"
    if ($LASTEXITCODE) { throw 'Could not fetch PR.' }
    $head = git -C $dir rev-parse refs/heads/review
    if ($head -ne $pr.headRefOid) { throw 'PR changed. Retry.' }
    $base = git -C $dir merge-base $pr.baseRefOid $head
    if ($LASTEXITCODE) { throw 'No common ancestor.' }
    java Build.java build
    if ($LASTEXITCODE) { throw 'Build failed.' }
    $options = @()
    if ($Module) { $options = @('--scope',$Module) }
    java -jar build/prscope.jar review --repo $dir --base $base --head $head @options --serve --open
    if ($LASTEXITCODE) { throw 'Review failed.' }
  } finally { Remove-Item -LiteralPath $dir -Recurse -Force }
} finally { Pop-Location }
