# Asset packaging only: select and repack the supported icons from a reference atlas.
param([Parameter(Mandatory=$true)][string]$SpriteSheet)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$appDirectory = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../pokebros'))
$entries = Get-Content -LiteralPath (Join-Path $appDirectory 'data/pokemon-gen4.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$formCells = @{rotomheat=1082; rotomwash=1084; rotomfrost=1081; rotomfan=1080; rotommow=1083; castformsunny=1069; castformrainy=1067; burmysandy=1073; burmytrash=1074; wormadamsandy=1075; wormadamtrash=1076; shelloseast=1078; gastrodoneast=1079; arceusbug=1278; arceusdark=1279; arceusdragon=1280; arceuselectric=1281; arceusfighting=1283; arceusfire=1284; arceusflying=1285; arceusghost=1286; arceusgrass=1287; arceusground=1288; arceusice=1289; arceuspoison=1290; arceuspsychic=1291; arceusrock=1292; arceussteel=1293; arceuswater=1294; giratinaorigin=1085; castformsnowy=1068; deoxysattack=1070; deoxysdefense=1071; deoxysspeed=1072; cherrimsunshine=1077; shayminsky=1086}
$sourceAtlas = [Drawing.Image]::FromFile((Resolve-Path -LiteralPath $SpriteSheet).Path)
$atlas = [Drawing.Bitmap]::new(480, [int]([Math]::Ceiling(($entries.Count + 1) / 12) * 30))
$graphics = [Drawing.Graphics]::FromImage($atlas)
$icons = [ordered]@{}
try {
  $graphics.CompositingMode = [Drawing.Drawing2D.CompositingMode]::SourceCopy
  $graphics.Clear([Drawing.Color]::Transparent)
  $cell = 1
  foreach ($entry in $entries) {
    $sourceCell = if ($formCells.ContainsKey($entry.id)) { $formCells[$entry.id] } else { $entry.num }
    $sourceRect = [Drawing.Rectangle]::new(($sourceCell % 12) * 40, [int][Math]::Floor($sourceCell / 12) * 30, 40, 30)
    $targetRect = [Drawing.Rectangle]::new(($cell % 12) * 40, [int][Math]::Floor($cell / 12) * 30, 40, 30)
    $graphics.DrawImage($sourceAtlas, $targetRect, $sourceRect, [Drawing.GraphicsUnit]::Pixel)
    $icons[$entry.id] = $cell
    $cell++
  }
  $atlas.Save((Join-Path $appDirectory 'public/portal/assets/pokemonicons-sheet.png'), [Drawing.Imaging.ImageFormat]::Png)
  [IO.File]::WriteAllText((Join-Path $appDirectory 'public/portal/assets/pokemon-icons.json'), ($icons | ConvertTo-Json) + "`n", [Text.UTF8Encoding]::new($false))
  Write-Output "Packed $($entries.Count) supported Pokemon icons into a 480 x $($atlas.Height) atlas."
} finally {
  $graphics.Dispose()
  $atlas.Dispose()
  $sourceAtlas.Dispose()
}
