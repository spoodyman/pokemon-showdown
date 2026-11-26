# Pack original indexed item graphics without scaling or resampling them.
$ErrorActionPreference = 'Stop'
node (Join-Path $PSScriptRoot 'pack-pokebros-item-palettes.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Palette packing failed.' }
Add-Type -AssemblyName System.Drawing
$sourceDirectory = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../tmp/item-sprite-source'))
$assetDirectory = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../pokebros/public/portal/assets'))
$manifest = Get-Content -LiteralPath (Join-Path $sourceDirectory 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$atlas = [Drawing.Bitmap]::new(384, [int]([Math]::Ceiling($manifest.items.Count / 12) * 32))
$graphics = [Drawing.Graphics]::FromImage($atlas)
try {
  $graphics.Clear([Drawing.Color]::Transparent)
  $graphics.CompositingMode = [Drawing.Drawing2D.CompositingMode]::SourceCopy
  foreach ($item in $manifest.items) {
    $sprite = [Drawing.Bitmap]::new((Join-Path $sourceDirectory ($item.id + '.png')))
    try {
      $x = [int](($item.cell % 12) * 32 + [Math]::Floor((32 - $sprite.Width) / 2))
      $y = [int]([Math]::Floor($item.cell / 12) * 32 + [Math]::Floor((32 - $sprite.Height) / 2))
      $graphics.DrawImageUnscaled($sprite, $x, $y)
    } finally { $sprite.Dispose() }
  }
  $atlas.Save((Join-Path $assetDirectory 'items-gen4.png'), [Drawing.Imaging.ImageFormat]::Png)
  Write-Output "Packed $($manifest.items.Count) item sprites into the local atlas."
} finally { $graphics.Dispose(); $atlas.Dispose() }
