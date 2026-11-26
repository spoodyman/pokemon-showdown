param(
  [Parameter(Mandatory=$true)][string]$SoundArchive,
  [Parameter(Mandatory=$true)][string]$NitroDirectory,
  [Parameter(Mandatory=$true)][string]$Plan,
  [Parameter(Mandatory=$true)][string]$OutputDirectory
)
$ErrorActionPreference = 'Stop'
$directory = (Resolve-Path -LiteralPath $NitroDirectory).Path
$assembly = [Reflection.Assembly]::LoadFrom((Join-Path $directory 'Nitro Studio 2.exe'))
foreach ($name in $assembly.GetManifestResourceNames()) {
  if (!$name.EndsWith('.dll.compressed')) { continue }
  $stream = $assembly.GetManifestResourceStream($name)
  $inflate = New-Object IO.Compression.DeflateStream($stream, [IO.Compression.CompressionMode]::Decompress)
  $fileName = $name.Substring(8).Replace('.compressed', '')
  if ($fileName -notmatch '^[a-z0-9. -]+\.dll$') { throw "Invalid dependency name" }
  $target = [IO.File]::Create((Join-Path $directory $fileName))
  try { $inflate.CopyTo($target) } finally { $target.Dispose(); $inflate.Dispose(); $stream.Dispose() }
}
[void][Reflection.Assembly]::LoadFrom((Join-Path $directory 'nitrofileloader.dll'))
$archive = New-Object NitroFileLoader.SoundArchive((Resolve-Path -LiteralPath $SoundArchive).Path)
$ids = Get-Content -LiteralPath $Plan -Raw | ConvertFrom-Json
$output = New-Item -ItemType Directory -Force $OutputDirectory
$metadata = @()
foreach ($id in $ids) {
  $sequence = $archive.Sequences | Where-Object { $_.Index -eq $id }
  if (!$sequence) { throw "Missing sequence $id" }
  $sequence.File.ReadCommandData()
  $mixer = New-Object GotaSequenceLib.Playback.Mixer
  $player = New-Object GotaSequenceLib.Playback.Player($mixer)
  try {
    $player.PrepareForSong([GotaSequenceLib.Playback.PlayableBank[]]@($sequence.Bank.File), $sequence.Bank.GetAssociatedWaves())
    $player.LoadSong($sequence.File.Commands, 0)
    $player.NumLoops = 0
    $player.Volume = $sequence.Volume
    $player.Record((Join-Path $output.FullName "$id.wav"))
    $metadata += @{ id = $id; name = $sequence.Name; volume = $sequence.Volume }
  } finally { $player.Dispose(); $mixer.Dispose() }
  if ($metadata.Count % 25 -eq 0) { Write-Output "Rendered $($metadata.Count)/$($ids.Count)" }
}
ConvertTo-Json -InputObject @($metadata) | Set-Content (Join-Path $output.FullName 'rendered.json') -Encoding UTF8
