<#
.SYNOPSIS
  Publie une nouvelle version du système Arcana sur GitHub.

.DESCRIPTION
  1. Met à jour "version" et "download" dans system.json.
  2. Committe ce changement, crée le tag vX.Y.Z et pousse le tout.
  3. GitHub Actions (.github/workflows/release.yml) construit arcana.zip et publie la release.
  Foundry et The Forge voient alors la mise à jour via l'URL de manifest.

  Les autres changements doivent déjà être committés : le script refuse de partir
  si le dépôt contient des modifications en attente.

.EXAMPLE
  .\outils\publier.ps1 0.5.0
#>
param(
  [Parameter(Mandatory)]
  [ValidatePattern('^\d+\.\d+\.\d+$')]
  [string] $Version
)

$ErrorActionPreference = "Stop"
$racine = Split-Path $PSScriptRoot -Parent
$tag = "v$Version"

function Invoke-Git { git -C $racine @args; if ($LASTEXITCODE) { throw "git $args a échoué" } }

if (git -C $racine status --porcelain) {
  throw "Des modifications ne sont pas committées. Committe-les (ou annule-les) avant de publier."
}
if (git -C $racine tag --list $tag) { throw "Le tag $tag existe déjà." }

$chemin = Join-Path $racine "system.json"
$texte = [IO.File]::ReadAllText($chemin, [Text.Encoding]::UTF8)
$texte = $texte -replace '"version":\s*"[^"]*"', "`"version`": `"$Version`""
$texte = $texte -replace '(releases/download/)v[^/]+(/arcana\.zip)', "`${1}$tag`${2}"
[IO.File]::WriteAllText($chemin, $texte, (New-Object Text.UTF8Encoding $false))

Invoke-Git add system.json
Invoke-Git commit -m "Version $Version"
Invoke-Git tag $tag
Invoke-Git push origin HEAD
Invoke-Git push origin $tag

Write-Host "Tag $tag poussé. La release se construit sur https://github.com/azopyros/arcana/actions" -ForegroundColor Green
