<#
.SYNOPSIS
  Génère des portraits avec ComfyUI (SDXL, en local) et les range dans un dossier de Foundry.

.DESCRIPTION
  Un style est ajouté à chaque description :
    - arcana  : peinture de grimoire enluminé (vélin chaud, encre, oxblood et or), le style de la maison ;
    - fantasy : illustration de personnage façon D&D (peinture numérique détaillée) ;
    - photo   : portrait photographique réaliste.
  Cadrage « buste » (tête et épaules, carré : l'image sert aussi de token, que l'anneau découpe en cercle)
  ou « mi-corps » (jusqu'à la taille, format portrait : pour montrer une arme, une pose).
  ComfyUI doit tourner (API locale, port 8188 par défaut).

.EXAMPLE
  .\portrait.ps1 -Nom henry -Description "human adventurer in his thirties, short brown hair, trimmed beard, worn leather armor"
.EXAMPLE
  .\portrait.ps1 -Nom capitaine -Style fantasy -Cadrage mi-corps -Dossier portraits-ia -Description "..."
#>
param(
  [Parameter(Mandatory)] [string] $Nom,
  [Parameter(Mandatory)] [string] $Description,
  [string] $NegatifEnPlus = "",
  # Image de départ (img2img) : garde la composition ; -Force règle la part réinventée (0.3 proche … 0.8 très libre).
  [string] $Image = "",
  [double] $Force = 0.5,
  [ValidateSet("arcana", "fantasy", "photo")] [string] $Style = "arcana",
  [ValidateSet("buste", "mi-corps")] [string] $Cadrage = "buste",
  [string] $Dossier = "arcana-portraits",
  [int] $Nombre = 2,
  [long] $Graine = -1,
  [int] $Etapes = 30,
  [string] $Modele = "sd_xl_base_1.0.safetensors",
  [string] $Serveur = "http://127.0.0.1:8188"
)

$ErrorActionPreference = "Stop"
$destination = Join-Path $env:LOCALAPPDATA "FoundryVTT\Data\$Dossier"
New-Item -ItemType Directory -Force $destination | Out-Null
if ( $Graine -lt 0 ) { $Graine = Get-Random -Minimum 1 -Maximum 2147483647 }

# Cadrage : carré pour un buste (et un token), format portrait pour un personnage jusqu'à la taille.
if ( $Cadrage -eq "mi-corps" ) {
  $cadrageTexte = "upper body portrait, waist up, centered"
  $largeur = 896; $hauteur = 1152
} else {
  $cadrageTexte = "head and shoulders portrait, centered, facing the viewer"
  $largeur = 1024; $hauteur = 1024
}

$negatifCommun = "text, letters, watermark, signature, frame, border, multiple people, cropped head, out of frame, " +
  "deformed face, extra fingers, extra limbs, bad hands, bad anatomy"

switch ( $Style ) {
  "photo" {
    $styleTexte = "RAW photo, natural skin texture with visible pores, sharp focus on the eyes, highly detailed face, " +
      "cinematic natural light, 85mm lens, f/4, professional photography"
    $negatif = "painting, illustration, drawing, digital art, cartoon, anime, 3d render, cgi, plastic skin, airbrushed, " +
      "blurry, motion blur, out of focus, depth of field blur, noise, grain, oversaturated, HDR, $negatifCommun"
    $cfg = 5.0
  }
  "fantasy" {
    $styleTexte = "fantasy character art, Dungeons and Dragons character illustration, detailed digital painting, " +
      "dramatic rim lighting, rich colors, intricate costume details, expressive face, professional concept art"
    $negatif = "photo, photorealistic, 3d render, anime, chibi, cartoon, blurry, low quality, $negatifCommun"
    $cfg = 6.5
  }
  default {
    $styleTexte = "fantasy character portrait, oil painting in the style of an illuminated grimoire, warm vellum tones, " +
      "iron-gall ink linework, muted palette of oxblood red and antique gold, soft candlelight, painterly brushstrokes, " +
      "detailed expressive face, simple dark background"
    $negatif = "photo, photorealistic, 3d render, anime, blurry, $negatifCommun"
    $cfg = 6.5
  }
}

$positif = "$Description, $cadrageTexte, $styleTexte"
if ( $NegatifEnPlus ) { $negatif = "$NegatifEnPlus, $negatif" }

# Graphe ComfyUI (format API) : SDXL de base, sans refiner (plus rapide et plus sûr sur 8 Go de mémoire vidéo).
$graphe = @{
  "1" = @{ class_type = "CheckpointLoaderSimple"; inputs = @{ ckpt_name = $Modele } }
  "2" = @{ class_type = "CLIPTextEncode"; inputs = @{ text = $positif; clip = @("1", 1) } }
  "3" = @{ class_type = "CLIPTextEncode"; inputs = @{ text = $negatif; clip = @("1", 1) } }
  "4" = @{ class_type = "EmptyLatentImage"; inputs = @{ width = $largeur; height = $hauteur; batch_size = $Nombre } }
  "5" = @{ class_type = "KSampler"; inputs = @{
    model = @("1", 0); positive = @("2", 0); negative = @("3", 0); latent_image = @("4", 0)
    seed = $Graine; steps = $Etapes; cfg = $cfg; sampler_name = "dpmpp_2m"; scheduler = "karras"; denoise = 1.0
  } }
  "6" = @{ class_type = "VAEDecode"; inputs = @{ samples = @("5", 0); vae = @("1", 2) } }
  "7" = @{ class_type = "SaveImage"; inputs = @{ images = @("6", 0); filename_prefix = "$Dossier/$Nom" } }
}

# img2img : l'image est envoyée à ComfyUI, ramenée à environ 1 mégapixel (proportions gardées),
# encodée, puis seulement en partie re-bruitée.
if ( $Image ) {
  Add-Type -AssemblyName System.Net.Http
  $client = New-Object System.Net.Http.HttpClient
  $formulaire = New-Object System.Net.Http.MultipartFormDataContent
  $contenu = New-Object System.Net.Http.ByteArrayContent(, [IO.File]::ReadAllBytes($Image))
  $formulaire.Add($contenu, "image", [IO.Path]::GetFileName($Image))
  $formulaire.Add((New-Object System.Net.Http.StringContent("true")), "overwrite")
  $envoi = $client.PostAsync("$Serveur/upload/image", $formulaire).Result
  if ( -not $envoi.IsSuccessStatusCode ) { throw "Envoi de l'image refusé : $($envoi.StatusCode)" }
  $nomEnvoye = ($envoi.Content.ReadAsStringAsync().Result | ConvertFrom-Json).name

  $graphe["8"] = @{ class_type = "LoadImage"; inputs = @{ image = $nomEnvoye } }
  $graphe["9"] = @{ class_type = "ImageScaleToTotalPixels"; inputs = @{ image = @("8", 0); upscale_method = "lanczos"; megapixels = 1.0; resolution_steps = 8 } }
  $graphe["10"] = @{ class_type = "VAEEncode"; inputs = @{ pixels = @("9", 0); vae = @("1", 2) } }
  $graphe["11"] = @{ class_type = "RepeatLatentBatch"; inputs = @{ samples = @("10", 0); amount = $Nombre } }
  $graphe["5"].inputs.latent_image = @("11", 0)
  $graphe["5"].inputs.denoise = $Force
  $graphe.Remove("4")
}

$corps = @{ prompt = $graphe; client_id = "arcana" } | ConvertTo-Json -Depth 10
$reponse = Invoke-RestMethod -Method Post -Uri "$Serveur/prompt" -Body ([Text.Encoding]::UTF8.GetBytes($corps)) -ContentType "application/json"
$id = $reponse.prompt_id
Write-Host "Génération lancée ($Style, $Cadrage, graine $Graine, $Nombre image(s))…"

# Attente du résultat.
$debut = Get-Date
do {
  Start-Sleep -Seconds 2
  $historique = Invoke-RestMethod "$Serveur/history/$id"
  $entree = $historique.$id
  if ( ((Get-Date) - $debut).TotalMinutes -gt 10 ) { throw "ComfyUI n'a pas répondu en 10 minutes." }
} until ( $entree -and $entree.outputs )

if ( $entree.status.status_str -eq "error" ) { throw "Erreur ComfyUI : $($entree.status.messages | ConvertTo-Json -Depth 5)" }

# Récupération des images, avec le prompt complet à côté pour pouvoir le refaire.
$fichiers = foreach ( $sortie in $entree.outputs."7".images ) {
  $url = "$Serveur/view?filename=$([uri]::EscapeDataString($sortie.filename))&subfolder=$([uri]::EscapeDataString($sortie.subfolder))&type=$($sortie.type)"
  $cible = Join-Path $destination $sortie.filename
  Invoke-WebRequest -Uri $url -OutFile $cible -UseBasicParsing
  $cible
}
$reglages = [ordered]@{
  positif = $positif; negatif = $negatif; modele = $Modele; graine = $Graine; etapes = $Etapes; cfg = $cfg
  echantillonneur = "dpmpp_2m / karras"; taille = $(if ( $Image ) { "~1 Mpx, proportions de l'image" } else { "$largeur x $hauteur" })
  images = $Nombre; imageDeDepart = $Image; force = $(if ( $Image ) { $Force } else { 1.0 })
}
$reglages | ConvertTo-Json | Set-Content (Join-Path $destination "$Nom-$Graine.prompt.json") -Encoding UTF8
Write-Host ("Terminé en {0:N0} s." -f ((Get-Date) - $debut).TotalSeconds)
$fichiers
