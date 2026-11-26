# Diamond move sound export

Runtime assets are in `public/portal/assets/battle/diamond/`. Regeneration is an
offline build step; the standalone app does not need Python, Nitro Studio, a ROM,
FFmpeg, or the reference Showdown repository.

Sources used for this export:

- [pret/pokediamond](https://github.com/pret/pokediamond/tree/b623abef1b4dfe204ca50aab42447ac00c134290),
  commit `b623abef1b4dfe204ca50aab42447ac00c134290`:
  `files/data/sound/sound_data.sdat` and `files/wazaeffect/we/narc_0001.bin`
  through `narc_0467.bin`. SDAT SHA-256:
  `c3f5535dfae0bde260b39accef3a72149d735d62aa4b68ec34ed4ba3516672c8`.
- [Nitro Studio 2 Deluxe v0.2.2.2](https://github.com/Lonk12/NitroStudio2Deluxe/releases/tag/v0.2.2.2),
  portable ZIP. Its GotaSequenceLib player renders the original sequences with
  their associated instrument banks and wave archives. The GUI is not launched.
- [Gen 4 animation command documentation](https://github.com/pret/pokeplatinum/blob/main/asm/macros/btlanimcmd.inc)
  helped identify the command layout. All input animation and sound data here
  comes from **Diamond**, not the Platinum animation files.
- FFmpeg 4.2.2 / libmp3lame, 44.1 kHz stereo, 64 kbps, no copied metadata.

With Python 3.8+, Node 22+, Windows PowerShell and FFmpeg available:

1. Put the original `narc_*.bin` files in a temporary `we` folder. Save the SDAT
   next to it and extract the portable Nitro Studio ZIP to a temporary folder.
2. Run `python build.py --scripts PATH_TO_WE --plan sequence-ids.json`.
3. Run `powershell -NoProfile -File render.ps1 -SoundArchive PATH_TO_SDAT -NitroDirectory PATH_TO_NITRO -Plan sequence-ids.json -OutputDirectory PATH_TO_WAVS`.
4. Run `python build.py --scripts PATH_TO_WE --waves PATH_TO_WAVS --metadata PATH_TO_WAVS/rendered.json --ffmpeg PATH_TO_FFMPEG`.

Run these commands from this tools directory, using absolute paths where useful.
Use `--output` to stage the generated files elsewhere before publishing them.
The manifest records each sound's sequence name, duration and SHA-256. It maps
all 467 moves, covering all 448 learnable moves in the current game. The 259
shared clips occupy approximately 3 MB.

## Fidelity and animation limitations

This exports original sound **data**, rendered by a desktop sequence player.
It is not an emulator recording. Source delays, repeats, charge/release branches
and panning are retained. Native task/emitter waits become 200 ms presentation
beats, neutral weather and the player-side script branch are selected, and the
browser mirrors panning for the opponent. Looped sounds stop at their script cue;
individual clips are bounded to six seconds. These are adaptations to Pokebros'
existing renderer, not a claim of cycle-accurate DS playback.

Growl, Roar, Hyper Voice, Howl and Chatter use the attacker's locally packaged cry;
the DS's special cry modulation is not emulated. Mirror Move and Nature Power
have no standalone sound and rely on the simulator's subsequent called move.
Failed downloads use the existing synthesized move fallback.

The DS animations are **not** ported. Their original binary scripts refer to
particle systems, native sprite functions, backgrounds, camera work and shared
animation resources. The [attack graphics archive](https://www.spriters-resource.com/ds_dsi/pokemondiamondpearl/asset/21068/)
contains graphics, not a complete playable animation set. The [move sound archive](https://sounds.spriters-resource.com/ds_dsi/pokemondiamondpearl/asset/428218/)
was also located, but browser verification prevented its download; none of its
recordings are included. The existing Showdown-style web effects are retained.

Original Pokemon sound data belongs to Nintendo, Game Freak and The Pokemon
Company; it is not covered by Showdown's engine license. Export tools retain
their respective upstream licenses and are not bundled into the application.
