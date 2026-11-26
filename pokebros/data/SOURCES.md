# Local catalogue sources

`pokemon-gen4.json` was extracted on 2026-11-25 from the Gen 4 mod in the sibling
Pokémon Showdown reference checkout, based on upstream commit `c7fa6f165`.
It contains only Pokédex numbers 1–493, species/forms introduced in Generations
1–4, and the corresponding Generation 4 types, base stats, abilities and English
ability descriptions. Evolution links are intersected with the supported set.

Showdown source data is MIT licensed; see `SHOWDOWN-LICENSE.txt`. The catalogue
loads local snapshots. Missions run the separately bundled Showdown simulator
in `vendor/battle-engine.cjs`; no runtime files come from the reference checkout,
Showdown server or Showdown client application.

To refresh the snapshot deliberately, build the reference checkout and run
`node tools/export-pokebros-pokedex.cjs` from its root. Review the diff and run
`npm --prefix pokebros test`. This is not an application installation step.

`battle-gen4.json` was extracted from the same reference checkout on 2026-11-25
using `node tools/export-pokebros-battle.cjs`. It contains gender data and
Generation 4 level-up learnsets for all 530 supported species/forms, 448 move
descriptions/stat lines and all 25 natures. Forms inherit their base species'
learnsets where applicable. Only sources marked `4L` are included; no later
generation moves or hidden abilities are used. Pokébros stores individual battle
details and calculates stats itself from these snapshots, without the simulator.

Pokémon characters belong to Nintendo, Game Freak and The Pokémon Company.
The local Charizard and Pikachu illustrations were sourced from:

- https://www.pokemon.com/static-assets/content-assets/cms2/img/pokedex/full/006.png
- https://www.pokemon.com/static-assets/content-assets/cms2/img/pokedex/full/025.png

Rajdhani is bundled with its OFL license in `public/portal/assets/`.

The twelve starter illustrations in `public/portal/assets/starters/` were sourced
from the same official Pokémon.com image directory, with numbers 001, 004, 007,
152, 155, 158, 252, 255, 258, 387, 390 and 393. For example:
https://www.pokemon.com/static-assets/content-assets/cms2/img/pokedex/full/393.png
These legacy illustrations are no longer used for collection cards or reveals.
The local pixel sprite atlas documented in
`public/portal/assets/pokemon-icons-SOURCES.txt` is cached for offline use and
remains the still-image fallback, including box cards, details and reveals.

Party idle sprites are bundled in `public/portal/assets/pokemon-idle/`, with
source filenames recorded in `public/portal/assets/pokemon-idle.json`.
They were downloaded on 2026-11-25 from
https://play.pokemonshowdown.com/sprites/gen5ani/ using
`node tools/export-pokebros-idle.mjs`. These Black/White-style pixel animations
cover 529 of our 530 Gen 1–4 species/forms, plus 94 female variants (623 GIFs).
Spiky-eared Pichu has no animation in that library and retains its still icon.
No Gen 5 or later species or battle data is added. Credits: Nintendo, Game Freak,
The Pokémon Company and the Smogon / Pokémon Showdown sprite contributors;
related sprite project: https://github.com/smogon/sprites.
The app serves these assets itself without contacting Showdown at runtime.

The app icons are rendered from the local `app-icon.svg`. QR library versions,
sources and licenses are recorded in `public/vendor/SOURCES.txt`.

The standalone shop catalog `items-gen4.json` contains the 210 standard items
from `Dex.mod('gen4').items`, excluding later generations and nonstandard items.
English descriptions use the Gen 4 text overrides. It is exported by
`tools/export-pokebros-items.cjs`; the existing Showdown data license applies.
Pokébros medicine rules and coin prices are separate application data. Original
item graphics and their sources are documented in
`public/portal/assets/items-SOURCES.txt`.

`evolutions-gen4.json` contains 249 evolution rules exported from the reference
checkout's `Dex.mod('gen4')` with `node tools/export-pokebros-evolutions.cjs`.
Both ends of each rule are restricted to the supported Gen 1–4 catalog. The
snapshot preserves trigger type, item, level, condition and target gender.
Only actual `useItem` and item-bearing `trade` rules power direct item use;
inherited modern item fields on Gen 4 location evolutions are not used.
The Showdown data license above applies. Runtime uses only this local snapshot.

`public/portal/assets/battle/fx/evolution.wav` and `evolution-complete.wav` are
original synthesized Pokébros music cues, generated with
`node tools/create-pokebros-evolution-audio.cjs`. They use generated waveforms
and original note sequences, without samples or melodies from the Pokémon games.
