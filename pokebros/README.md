# Pokébros

Pokébros is an independent application for Broweekend 2027. This directory is the
complete app: its own HTTP server, accounts, admin tools, UI, artwork and Pokémon
catalogue. It can be copied out of this repository and run on its own.

The surrounding Pokémon Showdown checkout is reference material. Pokébros does
not start its server, use its client, or require its build, configuration or
installed packages. A standalone snapshot of the Generation 4 battle rules is
bundled inside `vendor/`; no runtime files are loaded from the reference checkout.

## Battle page and live challenges

**Battle** (`/battle`) sits immediately after **Missions** in the bottom bar.
Choose **Bros** for a CPU match against a snapshot of another bro's current party,
or send a **Live challenge**. Both bros open Battle; the recipient accepts or
declines there. An invitation expires after five minutes and the sender can cancel
it. Accepting captures both current parties and reserves both trainers until the
match ends. Only one battle, including mission battles, can be active per trainer.
Borrowing a bro's party for a CPU match does not reserve or affect that bro.

Both teams use the higher of the two trainer levels, only for this match. They
start healthy with full HP/PP. Saved Pokémon, levels, HP, status, PP and held items
stay unchanged afterward, including consumed held items. Bro battles reject all
bag-item use on the server; held items still work through the battle simulator.
NPC battles allow Potions, which consume a turn and stay spent in the bag.

Every completed win gives **1 Pokécoin**. Every loss, forfeit or single-player
timeout costs **1 Pokécoin**, floored at zero. Live matches settle both wallets;
CPU matches change only the challenger's wallet. Draws award and deduct nothing.
Repeat matches have the same rewards. These battles never grant levels or complete
missions. Simulator state and reward settlement commit together; duplicate
requests, refreshes and reconnects do not repeat turns or payments.

Live choices are stored privately until both required choices are ready. Both
clients receive the same simulator events from their own side of the battlefield.
There are three minutes per decision. A missing player forfeits at the deadline;
if neither player chooses, the match is a draw. Disconnected players can return
to Battle and resume before the deadline. Live play requires a connection.

**NPCs** use their configured names and artwork. The rival uses the starter saved
in Chapter 2 and is unavailable until that choice exists. The Professor hosts the story and is not a battle opponent. Other NPCs have themed
default parties: Nurse (Chansey), Rocket grunt (Rattata/Zubat), Shopkeeper
(Meowth), and eight gym leaders with Rock, Grass, Fighting, Water, Ghost, Steel,
Ice and Electric teams respectively. These NPC teams learn level-appropriate
moves for the match; a bro's selected moves are preserved when levels are matched.

## Mission, chapter and evolution music

Open **Admin → Music** (`/admin/music`) to select and preview a song for each
mission, chapter and evolution phase, then choose **Save song**. The picker discovers audio files
in `public/portal/assets/battle` and its `fx` subfolder, including your added songs.
Add MP3, OGG, WAV, M4A, AAC or FLAC files to either folder and choose **Refresh
songs**; no code change or server restart is needed. Filenames become song labels;
spaces and special characters are supported. Images and nested folders are ignored.
Preview playback depends on your browser supporting the audio encoding. Chapters and evolutions
can also use **No music**. If a saved file is removed or renamed, the picker shows
it as unavailable and that scene uses its default until the file returns or you
save another song. Keep files in place for existing attempts. Chapter music loops without restarting between dialogue
lines and the chapter ending, pauses while hidden, and stops when the player closes
or returns to Chapters. Switching chapters starts the next chapter’s selected song. The story's music
button can mute or enable it; a tap also enables audio if the browser blocks it.

Mission 1 defaults to its existing Diamond/Pearl Rival theme. Each mission attempt
locks in its configured song when started. Changes apply to the next start, not
an ongoing attempt or chapter. Battle-page matches choose a random theme once per
match; both live players hear the same selection. Wins retain the trainer victory
song. Settings survive server restarts and **Reset adventure**. The reset clears
casual matches and live challenges along with other adventure progress.

## Give items, Pokémon and Pokécoins

In **Admin → Your bros**, choose **Give** beside an active bro, including an admin
who plays. Choose **Items** to browse the bag/shop's game sprites. Search by name
or effect, or filter by Medicine, Balls, Held items or Berries. Browse 12 items per
page with **Previous** and **Next**, select an item and enter a whole quantity
from 1 to 999. Filtering clears a selection that no longer matches. The selected
gift and action buttons remain visible below the scrolling list.
**Give items** adds that amount to their existing bag. New bags still
start with 5 Potions and 10 Poké Balls before adding the gift.

Choose **Pokécoins** to grant 1–999 coins. The panel shows the current balance and
balance after the gift. **Give Pokécoins** adds coins without spending the admin's
balance. New wallets still start with 10 coins. Coin gifts work during battles,
use the same once-only receipt protection as other gifts, and appear in Bag/Shop.

Choose **Pokémon** to search by name or Pokédex number and give one Pokémon from
Generations 1–4, including supported forms. A bro without a starter can receive
one of the 12 starters first; this becomes their saved first partner for chapters
and missions. Later gifts can be any supported Pokémon. Pokémon arrive at the
bro’s shared level, with full HP, max IVs and level-appropriate moves. The gift
goes to the party if there is room, otherwise to the Pokébox. Pokémon received
during a battle can join the next battle; the current team stays the same.

Gifts need a connection. If confirmation is lost, use **Retry gift** to confirm the
same gift without duplicating it, even after closing and reopening the dialog in
that browser tab. Open the party or Pokébox again to see new Pokémon; an open bag
refreshes within 15 seconds. **Reset adventure** clears gifted Pokémon, item and coin
balances and gift receipts too, preserving roster and NPC configurations.

## View a bro's party, Pokébox and bag

In **Admin → Your bros**, choose **View** beside any bro, including disabled
accounts. Switch between **Party**, **Pokébox** and **Bag**. Party shows six slots;
the box shows 20 slots per page. Tap a Pokémon to view its saved HP, status, held
item, nature, ability, stats and moves. This view has no edit, transfer or item-use
controls. Bag shows the bro's coin balance and items in their bag, with quantities,
game sprites, search and category filters. Held items appear with their Pokémon.

Use **Refresh** to load changes; viewing requires a connection. During battle,
HP and items reflect the last saved state until the battle ends. Opening View
does not initialize or change progress, enable a disabled account, or replace
the admin's own party/bag. Close the view and choose **Give** to send gifts.
`GET /api/trainer-portal/accounts/:id/overview` requires an active admin session
and returns only public account details, the collection, bag and battle flag.

## Trainer artwork

In **Admin → Your bros**, choose **Artwork** or a bro’s avatar to manage three
independent images: front view, back view and profile avatar. This also works for
promoted trainers and administrators. Each upload saves automatically; replace
or remove an individual image without affecting the other slots or access code.

Choose a separate PNG, JPEG or WebP file for each view, at most 10 MB per file.
The browser preserves proportions and transparency, downsizing front/back images
to at most 1024 pixels per side and avatars to 512. It uploads a static PNG;
animated images use a single frame. Use a square portrait for the circular avatar
shown in the roster and as the player menu button. Initials appear when no avatar is
available. Images and previews need a connection and are not cached by the PWA.

For purple backdrops, choose **Remove purple background** below a saved image.
Adjust **Removal strength**, compare with **Show original**, then choose
**Save cutout** to replace that image with a transparent PNG. **Cancel** or closing
the editor discards the preview. Other image slots are unaffected. Processing runs
locally in the browser; loading and saving need a connection. The tool removes
purple connected to the image edges and keeps the original dimensions. Check hair
and clothing before saving: similarly colored details and enclosed purple areas
may need manual cleanup. Keep your original upload if you want to restore it later.

Artwork is stored in the account SQLite database, so ordinary database backups
and imports include it. Images are served only to administrators or their owning
trainer. Only administrators can upload, replace or remove artwork. The server
validates dimensions, byte limits, PNG chunks and decompressed pixel data, then
re-encodes without metadata. Existing passwords, access codes, roles, sessions
and Pokémon collections are unchanged by artwork edits.

## NPC configuration

Open **Admin → NPCs** (`/admin/npcs`) from Admin home or the admin navigation.
The roster starts with thirteen fixed roles: Professor, Shopkeeper, Nurse, Team Rocket Grunt, Rival and
Gym leaders 1–8. Choose **Configure NPC**, enter a name of 1–40 characters, and
choose **Save name**. The role and gym number remain fixed when a name changes.

Each NPC has separate front, back and avatar image slots. Upload PNG, JPEG or
WebP files up to 10 MB each; the shared artwork editor normalizes them to PNG,
keeps transparency, and saves each slot independently. Replace, remove and
preview purple-background removal exactly as for bro artwork. Image uploads
save automatically; names use **Save name**. Only administrators can configure
NPC assets. Signed-in trainers can also view the rival's artwork for their mission and the
shopkeeper's artwork for the shop; other NPC artwork remains admin-only. These actions need a connection.

Names and artwork live in `npcs` and `npc_artwork` in the existing SQLite
database. Restarts and imports preserve edits; initial seeding only adds missing
roles. Existing accounts and Pokémon are unaffected. This screen configures the
cast; the rival mission below uses the saved rival. Nurse healing and other NPC
encounters are not enabled by configuration.

## Navigation

### Resetting the adventure

On **Admin home**, choose **Reset adventure** in **Start a new adventure** below
the navigation cards. Review the counts, type **RESET**, then confirm **Reset
adventure for everyone**. Cancel or closing the dialog leaves everything unchanged.
This is one global, permanent reset, including admins who play and disabled bros.

It clears all party and Pokébox Pokémon and their details, starter claims, battle
attempts, mission completions/rewards, shared levels, bag usage, Pokécoin balances, item-use receipts and chapter
progress. The rival's chosen Pokémon is removed. Everyone starts again at level 5
with 5 Potions, 10 Poké Balls and 10 Pokécoins; the first mission locks until the rival chooses
a starter again in Chapter 2. Chapters can then use the new starter choices.

The **bro roster and NPC configurations are preserved**: gamertags, passwords,
access codes, roles, active/disabled settings, trainer front/back/avatar artwork,
NPC names and all NPC artwork. Sessions stay signed in. Printed starter and gift
QR definitions stay valid; their claims clear, including used single-use cards,
so the same paper cards can be used for the new adventure.

Online screens detect the reset within 15 seconds. Offline screens keep their
snapshot until reconnecting, when old progress and unconfirmed QR scans are
discarded. Writes include an adventure version: delayed claims, battle turns and
chapter choices from before the reset cannot restore old progress. Confirmations
also carry a version, so a duplicate or retried reset cannot erase new progress.
The database changes and party deletion guard are restored together if the reset
fails. Only authenticated admins can preview or perform the reset; the POST also
requires the explicit confirmation, current version, account and same-origin token.

### Trainer screens

The party shows all six slots in one screen. Each Pokémon card shows its level,
gender, current/max HP, held item and condition (including poison, paralysis,
burn, sleep, freeze or fainting). Tap a card for its calculated stats, nature,
ability and moves with current/max PP, type, category, power, accuracy and
descriptions. Ability and move explanations are always visible.
Icon pills distinguish Physical (coral), Special (blue) and Status (purple).
Battery, lightning and target pills label PP, power and accuracy. Move details
show current/max PP; move-selection cards show base PP. Labels remain visible
alongside the icons, and pills wrap on narrow screens.
Choose **Edit Pokémon** in either the party or box panel to change nature, switch
between the species' Generation 4 abilities (when there is more than one), and
choose one to four different moves. Generation 4 level-up moves at or below
the Pokémon's current level are offered, plus moves it still knows from an earlier form. The larger editor stacks Nature,
Ability, move slots and available moves. Keep using the Nature dropdown; choose
an ability radio card to see its explanation alongside the alternatives. A species
with one ability shows a fixed, selected card. Tap **Move 1**, **Move 2**, **Move 3**
or **Move 4**, then pick a move radio card below. Each card shows its explanation,
required level, type, category, PP, power and accuracy. Moves in another slot are
marked and unavailable to prevent duplicates. **Empty slot** clears the selected
slot; keep at least one move. Save and Cancel remain available while scrolling.
**Save changes** applies the changes together; Cancel or closing the panel discards
unsaved edits. Editing needs a connection. The server checks ownership, ability
and move eligibility again when saving. Retained moves keep their current PP;
newly taught moves start with full PP. Changing nature recalculates stats and
does not heal HP or clear status.
**Send to Pokébox** and **Add to party** are inside this details panel; the one-to-six
party limits still apply. The Pokébox has 20 compact slots per page, with four
columns on phones and five on larger screens. Previous/Next browse the collection,
and the page is kept when switching between party and box. Cards show an animated
sprite, name, level, gender and HP bar, with indicators for status and held items.
Tap a card for full details and transfers. The details panel can scroll.
Party, Pokébox and Pokédex cards use locally bundled, looping pixel-art idle sprites, including the
female variant where available. These use Black/White-style animations for only
the supported Gen 1–4 Pokémon; the roster and battle rules remain Generation 4.
Fainted partners, reduced-motion settings and unavailable animations use the
existing still sprite. Animations stop when the app is hidden or you leave the
screen. Party, Pokébox and Pokédex details also animate; reveals keep the local pixel sprite atlas.
With live updates off, viewed animations are cached for offline use. A sprite
that has not been cached yet falls back to its still icon when offline.

Trainers begin at **level 5**, with full HP, no item and no status condition.
All Pokémon belonging to a trainer share one level, including boxed partners.
New gifts join at that trainer's current level. Existing collections are aligned
to their highest saved level without lowering any partner's level.
Gender follows the species' ratio (including fixed genders and genderless species);
nature and ability are initially assigned and can be edited. All six IVs are
always **31**, including on existing Pokémon. The upgrade preserves missing HP
and leaves fainted Pokémon fainted. EVs start at zero. Stats use
Generation 4 formulas and moves are up to four Generation 4 level-up moves available
at the shared level. HP, condition, item and move PP are stored alongside that individual
Pokémon and survive party/box transfers, restarts and database imports. This adds
the saved Pokémon information used by the rival mission described below.
An older offline collection needs one online refresh to receive the new details.

Pokébros is a single-page application. Trainer tabs, admin navigation and the
welcome screen switch views without reloading the document. Direct URLs,
bookmarks, browser Back/Forward and opening links in a new tab still work.
Back/Forward restores your scroll position. Pokédex filters stay in the URL;
returning to the Pokédex or roster preserves filters and unfinished roster input
for this session. Party and Pokébox share one live collection.

The bottom bar contains **My party**, **Pokébox**, **Pokédex**, **Bag**, **Missions**, **Battle** and **Scan QR**, from left
to right. Only the current page is highlighted. Scan QR opens
the shared scanner for starter and gift codes, with camera, photo and pasted-code
input. Confirm or discard a saved scan before scanning another. On phones and touch devices,
it spans the screen and sits against the bottom edge, with space for the home
indicator inside the bar. Desktop keeps the floating, rounded bar.

## Bag and missions

**Bag** (`/bag`) shows each trainer's saved inventory. Both existing and new
trainers receive **5 Potions** and **10 Poké Balls**, once. Visiting, reloading,
signing in again or restarting the server never refills spent items. A Potion
heals up to 20 HP for the active Pokémon during battle and consumes that turn;
it cannot revive a fainted partner or be wasted on a full-health partner.
Poké Balls are saved for future wild encounters and cannot be used on the rival's
Pokémon. The bag lists owned items and your Pokécoin balance. Each bro starts with 10 Pokécoins once per adventure, including existing bros when their wallet is first created.

Open a Pokémon in **My party** or **Pokébox** and select **Use item**.
Owned Potions (20 HP), Super Potions (50 HP), Hyper Potions (200 HP), Max Potions,
Antidotes, Paralyze Heals, Awakenings, Burn Heals, Ice Heals, Full Heals, Full
Restores, Revives and Max Revives are supported. Admins can give these through
**Your bros**. Extra medicine starts at zero. Revive restores half maximum HP
(rounded down, at least 1); Max Revive restores full HP. Other medicine cannot
revive. Full Restore heals and cures status; no-effect items cannot be spent.
Use outside battle requires a connection and an inactive battle. Each use has a
durable receipt: **Check and retry** after a lost response never spends twice,
even after a refresh or transferring the Pokémon.

The same **Use item** panel includes **Evolution**. It supports all 40 Gen 1–4
stone and trade-with-item evolutions, using the Gen 4 rules: Thunder Stone on
Pikachu, Metal Coat on Onix or Scyther, King's Rock on Poliwhirl or Slowpoke,
and the other supported pairs. Trading is not required. Gender requirements
still apply, including male Kirlia and female Snorunt. Incompatible items are
disabled with an explanation. One bag item is consumed; if the bag has no copy,
the Pokémon's matching held item can be consumed instead. Another held item
stays equipped. Evolution preserves identity, level, nature, max IVs, EVs, status,
remaining move PP, absolute HP damage and party/box placement. Fainted Pokémon
remain fainted. Stats and the corresponding legal ability slot update for the
new form. Known moves from earlier forms remain valid in Edit Pokémon; replacing
one removes that exception unless the new form can learn it at the current level.

After the server saves the change, a full-screen scene whitens the old sprite,
alternates the forms, and reveals the evolved partner in a bright burst. The
congratulations screen waits for **Continue**, returning to the same Pokémon
care panel and box page. **Skip animation** skips presentation only. Reduced
motion uses a brief reveal without flashing; hiding the app pauses the scene
and music. Admin → Music has separate **Evolution · Transformation** and
**Evolution · Congratulations** selections, both supporting **No music**.
Two original synthesized cues are provided as defaults. Transactions require
a connection and no active battle. Item consumption, species changes and the
replayable receipt commit together, so **Check and retry** cannot spend twice.

`src/evolutions.mjs` validates triggers and produces `{from, to, trigger}` inside
the caller's transaction. `public/portal/evolution-scene.js` only presents that
confirmed result; it never mutates the collection. The shared service also
supports simple numeric level thresholds for future reward flows. Automatic
level-up evolutions, trade without an item, friendship, location, and held-level
conditions are not enabled yet. Gen 4 location evolutions do not incorrectly use
modern inherited stone metadata. Original acquisition species are retained for
reward retries and the rival's unchosen-starter pool.

**Missions** (`/missions`) begins with **Your first rival**. It unlocks only after
the rival has a saved starter from Chapter 2. The player must also choose their
own starter. The screen refreshes while open and includes a manual Refresh button.
Mission cards use compact rows; expand **Battle rules** for encounter details.
Start a turn-based, Generation 4 singles battle against that saved starter with
your current party. Tap a move, switch to a healthy party member, or use a Potion.
Moves use their saved nature/ability, max IVs, Generation 4 type matchups, stats,
accuracy, PP and effects. Choose a replacement when your active Pokémon faints.
The battle log records moves, damage and conditions. Each attempt starts with
saved HP and status conditions, leading with the first healthy partner; at least
one party member must be healthy enough to battle. Base PP refills each attempt.
When an encounter ends (including forfeit), the engine’s remaining HP and status
are saved by Pokémon ID. Used Potions remain spent. Finish or leave an active
battle before editing, transferring or using medicine from party/box.

If all battle partners faint, every Pokémon currently in the party is fully healed
and cured; the box is unchanged. The wipe deducts 1 Pokécoin, stopping at zero.
Leaving a battle or reaching the turn limit preserves damage and costs no coin
unless the team was actually wiped. Recovery, HP persistence and the penalty
are committed with the battle result, so retries never charge twice.

Combat uses a private, standalone extraction of the Pokémon Showdown simulation
engine, with Generation 4 rules. The battlefield and rival theme come from
Showdown's Generation 4 assets. Your active partner faces the opponent using
locally bundled back animations; still icons are used with reduced motion or
when an animation is unavailable. HP panels, move buttons, party switches and
the battle log adapt to phone and desktop layouts inside Pokébros.
Six team indicators appear for each side, above and below the battlefield. A Poké
Ball means that partner has not entered this battle yet. Active partners have a
gold outline and a full-color idle animation; previously summoned partners on
the bench keep animating in muted gray. Fainted partners use a dark, still icon.
Dashed empty slots fill out teams with fewer than six Pokémon. These indicators
follow the summon and faint animations, keep their slot order when switching,
and remember revealed partners after refreshing. A new attempt starts fresh.
Reduced motion uses still icons for every partner. Use the separate partner
buttons below the moves to switch Pokémon.
Each new attempt opens with the rival's configured front image and your trainer's
back image from **Your bros**. Both trainers enter and stay on screen while the
rival delivers mission-specific Dutch dialogue, with their avatar beside the text.
Tap **Continue** to move the trainers aside and throw Poké Balls to summon their
first Pokémon. Missing artwork uses a placeholder.
Moves then play in the simulator's actual order, including their damage, healing,
stat/status changes, switches and fainting before the next action. Move buttons
stay disabled until playback finishes; the result/reward screen follows the final
animation. Physical, special and status moves use locally packaged Showdown effects
and shared animation patterns by category/type, rather than the full Showdown
client's per-move animation library. HP bars and their numbers move together over
1.1–2 seconds, depending on the amount of HP changed. Battle messages remain
visible for at least 1.8 seconds, with longer messages getting up to 3.2 seconds.
Stat increases show teal rising arrows and an ascending cue; decreases show
purple falling arrows and a descending cue. The affected stat and actual stage
change appear beside the Pokémon. Changes blocked by the stage limit display a
message without a change animation or cue. Reduced motion uses static stat
indicators and a short HP transition, keeping the same reading time.
Leaving the screen or hiding the app during a turn skips to its saved result.
Unacknowledged opening/victory dialogue and loss summaries resume when returning or refreshing.
After victory, the rival returns with a Dutch defeat message. **Continue** opens
the reward chatbox: the shared level visibly increases with a short rising chime.
The rival mission grants one shared level and 5 Pokécoins, both shown in the
reward chatbox; the receipt display also supports future item rewards. At level 100 it shows the maximum level
instead of an increase. **Back to missions** checks off the compact mission card
with an animation. Reduced motion uses short transitions and a static checkmark.
After a loss, the opponent returns and the same chatbox shows the saved Pokécoin
deduction and balance before/after, plus party recovery after a wipe. At zero
coins it explicitly shows no coins lost. Leaving an attempt without a wipe shows
no coin penalty and confirms that remaining HP/status were saved. Choose **Back
to missions** to dismiss this summary and retry; the mission stays unfinished.
Refreshing the summary never applies the penalty again.
Dialogue acknowledgements are saved on this browser, keyed to the account and
battle. Clearing browser storage or using another device can show the story again,
but cannot grant the server's reward a second time.
**Sound on / Sound off** toggles the selected battle theme and Diamond/Pearl victory theme, Pokémon cries, effects and
reward chime together. The device remembers your choice.
Non-music sounds (cries, effects, medicine cues and reward chimes) share a 3×
gain boost with a peak limiter for overlapping effects; the music volume stays unchanged.
If autoplay is blocked, press **Continue**, choose a battle action, or enable
**Sound off** to activate audio. Music
pauses when you leave the battle, hide the app, go offline or close its result.
After the final faint animation, winning switches from the rival battle theme to
Diamond/Pearl's **Victory! (Trainer Battle)**. It loops through the rival's defeat
dialogue and rewards, then stops on **Back to missions**. Continue and mute/unmute
keep the current position. Returning to an unacknowledged victory resumes its
victory theme; a page refresh restarts the track. Losses and forfeits never play it.
Every new attempt starts the track from the beginning. Returning to the same
encounter resumes its music; muting remains respected across attempts.
Pokémon cry when summoned (including switches) and when fainting. Cries match
the species/form and follow the ordered animation playback, including reduced
motion. Muting, leaving or hiding the app cancels current cries; returning does
not replay a finished turn. Missing audio cannot block the battle.
All 530 supported species/forms map to 494 locally packaged Showdown cries.
Moves now use original Diamond sound sequences rendered from the game's SDAT,
with a local mapping for all 467 Gen 4 moves (including all 448 currently learnable
moves). The 259 shared MP3 clips total about 3 MB. Multi-part and charge/release
moves select their corresponding cues. Growl and other voice moves use the
attacking species' existing local cry; DS-specific cry modulation is not emulated.
Mirror Move and Nature Power remain silent until the simulator emits the called
move. Explicit script delays/repeats are retained, with short adapted waits at
native animation barriers. This is original sound data with browser-adapted
sequencing, not a recording or exact reproduction of complete DS animations.
The existing Showdown-style move visuals remain: the original DS particle engine,
sprite tasks, camera effects and complete animation timing have not been ported.
Missing/unavailable move audio uses the previous category/type effect. Move audio
preloads for the current turn, respects Sound off, and cancels with the scene.
Throws, ball openings, impacts, stat changes, medicine and reward cues remain
original Pokébros synthesized effects.
Resisted hits use a muted thud, normal hits a sharp
impact, and super-effective hits a heavier layered impact. These follow the
simulator's result for each hit. Misses, immunity, recoil and residual damage
do not play a type-effectiveness impact. Each supported medicine
has its own cue, played only after confirmed use: Potion during battle, and all
medicines in party/box care panels. Failed uses stay silent. The battle Sound
setting also mutes these care cues. Move audio loads locally on demand and is cached for later use. Effects stop when
their scene closes, the app is hidden, or sound is muted.
The music is served locally, with byte-range support for mobile browsers; it is
not downloaded as part of offline installation. Cries are cached when encountered,
rather than downloading the whole library on installation. Viewed rear animations and the
battlefield can be displayed offline, but taking a turn still requires a connection.
Asset credits are in `public/portal/assets/battle-SOURCES.txt`. Maintainers can
repackage these assets with `node tools/export-pokebros-battle-assets.mjs` from
the repository root; that packaging step needs a connection, gameplay does not
contact Showdown.
Repackage cries with `node tools/export-pokebros-cries.mjs`.

The server saves each turn. Leaving the screen or reloading resumes the same
battle; **Leave battle** confirms a loss and allows a fresh attempt. A loss or
a 200-turn limit gives no reward and permits another try. Winning completes the
mission permanently and raises **every owned Pokémon by one shared level**, up
to level 100. This includes the Pokébox and future gifts. Stats recalculate while retaining damage: healthy partners gain only the
maximum-HP increase, and fainted partners stay fainted. The move editor offers any newly eligible moves; existing moves stay selected.
The rival's own Pokémon is unchanged. Completed missions cannot be replayed.
Completion, the level reward, 5 Pokécoins and the final battle state are committed
together. The coin reward applies to wins completed with this version; older
completed missions are not replayed or retroactively charged for wipes.
Repeated or concurrent requests cannot spend a second item, advance a second
turn or award a second level or coin reward for the same command.

Bag and mission snapshots can be viewed offline after an online visit. Battles
and item use require a connection. If a response is lost, reconnect or refresh
to load the committed turn. Offline progress never counts as a battle result.
Signing out clears the device's saved inventory and mission snapshots.

The private `vendor/battle-engine.cjs` snapshot is generated by the maintainer-only
`node tools/export-pokebros-engine.cjs` at the reference repository root. The app
ships that file and `vendor/battle-engine-LICENSE.txt`; it needs no package install
or Showdown server. The extraction includes inherited rule code needed to resolve
Generation 4, but trainers can only acquire the app's Generation 1–4 catalogue.
The API never accepts a client-supplied team, winner, HP value or reward. Saved
engine snapshots stay on the server; the UI receives only the encounter view.

Phones use portrait orientation. The phone-specific install manifest requests a
portrait lock, and the app also attempts the browser's orientation-lock API.
Browsers that cannot enforce it show a full-screen **Turn your phone upright**
prompt in landscape, including over open dialogs. Returning to portrait restores
the current screen without navigation or lost form input. Detection uses the
physical screen orientation so opening a keyboard does not trigger the prompt.
Desktop and larger tablet screens retain their normal orientation and manifest.

The signed-in player's avatar opens a menu in the top-right corner with
**Trainer guide** and **Sign out**. Admins also see **Admin panel**. The menu
supports arrow keys, Home/End, Escape and tapping outside to close. Signed-in
screens have no footer; the welcome screen keeps its footer and guide link.

Leaving the scanner stops its camera. Signing out or an expired session clears
the in-memory account screens. Printed QR sheets remain separate print documents.
With live reload disabled, the installed app can navigate between saved party
and box screens offline; signing in, admin actions and collection changes still
need a connection.

## Run

Install Node.js 22.18 or newer, then, from this directory:

```sh
npm start
```

Open **http://localhost:8000**. No dependency installation or build is needed.
Live reload is enabled: save a frontend or server file and open browsers refresh
automatically. Use `POKEBROS_HOT_RELOAD=0` for normal offline/PWA operation.
The server listens on all IPv4 network interfaces by default and prints this
PC's network URLs at startup. Use `POKEBROS_HOST=127.0.0.1` to restrict it to this
PC, for example when an HTTPS reverse proxy runs on the same machine.
From the repository root, `npm start` also launches this app. You can run its
commands explicitly from there with `npm --prefix pokebros start` and
`npm --prefix pokebros test`.

For a trusted HTTPS link with phone camera access, use `npm run start:https`
instead. See [HTTPS for the phone camera](#https-for-the-phone-camera).

Create or recover the first administrator:

```sh
npm run admin
```

Enter a gamertag (3–20 letters, numbers, spaces, underscores or hyphens, starting
with a letter or number) and a password (12–128 characters). Password entry is
hidden. There are no default credentials or public registration. Reusing a
gamertag in this local command replaces its password, grants admin access and
ends its sessions. Administrator passwords are case-sensitive.

## HTTPS for the phone camera

Stop the ordinary HTTP server, then run from the repository root or this folder:

```sh
npm run start:https
```

The first start downloads the official Cloudflare connector into `var/bin` and
checks its SHA-256 checksum against GitHub's release metadata. Later starts reuse
and verify that file. To install it separately, use `npm run setup:https`.

The command starts Pokébros privately on `127.0.0.1:8000`, enables Secure session
cookies, and opens a Cloudflare Quick Tunnel. Open the printed
**https://…trycloudflare.com** link on your phone and allow camera access. The
same link works on this PC, Wi-Fi and mobile data. The admin portal is `/admin`
on that link. No domain, certificate installation or extra router forwarding is
needed. HTTPS traffic reaches Cloudflare, passes through the encrypted tunnel,
and connects to the app over this PC's loopback interface.

Keep the command running; **Ctrl+C** stops both the app and tunnel and frees the port. Its current URL
and process IDs are in `var/https.json`; connector diagnostics are in
`var/https-tunnel.log`. If port 8000 is occupied, the command stops with an error
without terminating the other server. `POKEBROS_PORT` selects another local port.
`POKEBROS_DB` still selects the same persistent database and key.

Saved UI and backend changes reload automatically while the tunnel stays running,
so the HTTPS address and sign-in session stay the same during development.
Each full stop/start of the tunnel gets a new URL. Sign in again at the new address; bookmarks and
installed PWAs using the old address do not follow it. Offline collections belong
to the address where they were saved. Accounts, Pokémon and printed gift codes
remain in the same database across tunnel restarts.

This mode does not expose the HTTP listener to the LAN or WAN; use the HTTPS link
instead of the old IP address. Anyone with the link can reach the sign-in screen;
the existing account and admin checks still apply. Quick Tunnels require an
internet connection and have no uptime guarantee. They support up to 200
concurrent requests; use a named tunnel with your own domain for a permanent
address. See [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)
and the [official connector downloads](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/).

Automatic installation supports Windows x64/x86 and Linux. To use an existing
connector on another platform, set `POKEBROS_CLOUDFLARED` to its full executable
path. No system certificate store or Windows service is changed.

## Connect from a phone or public WAN IP

Start the app with `npm start`. It accepts IPv4 connections on port 8000 and prints
the PC's network addresses. `localhost` on a phone refers to the phone itself;
use the PC's LAN address while connected to the same Wi-Fi.

This is the plain HTTP option. For the phone camera and PWA installation, use
`npm run start:https` and its HTTPS link as described above.

On Windows, allow the app's port through the firewall. From this app directory,
run the following once in **PowerShell as Administrator**:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\tools\allow-network.ps1
```

The script creates or updates `Pokebros-HTTP-TCP-8000`, an inbound rule restricted
to TCP port 8000 and the installed `node.exe`, on Private and Public networks.
It records its verification result in `var/network-access.json`. For a custom
server port, pass `-Port 8080` (or the port you configured). To undo the default
rule, run `Remove-NetFirewallRule -Name Pokebros-HTTP-TCP-8000` as Administrator.
The script uses the standard [Windows firewall rule commands](https://learn.microsoft.com/en-us/powershell/module/netsecurity/new-netfirewallrule).

For access from the internet, configure the router to forward **TCP external port
8000 → this PC's LAN IPv4 address, internal port 8000**. Reserve that LAN address
in the router's DHCP settings so the forward keeps pointing to this PC.

| Connection | URL |
| --- | --- |
| This PC | `http://localhost:8000` |
| Same Wi-Fi/LAN | `http://PC-LAN-IP:8000` |
| Mobile data/internet | `http://YOUR-PUBLIC-WAN-IP:8000` |

Use the external port in the WAN URL if your router maps a different external
port to internal port 8000. Include `http://` and the port; this Node listener
does not serve HTTPS directly. To test WAN access, turn off the phone's Wi-Fi
and use mobile data. Some routers cannot reach their own WAN address from the LAN.

If LAN access works but WAN access fails, check the forwarding destination and
whether the router has a public IPv4 address. ISP CGNAT or an additional upstream
router can prevent ordinary port forwarding. See this manufacturer's
[port-forwarding troubleshooting guide](https://www.tp-link.com/us/support/faq/785/).

For public sign-in, use HTTPS to protect access codes and sessions in transit.
HTTPS also enables the phone camera and PWA features described below. Put an
HTTPS reverse proxy in front of the app, preserve the original Host header,
set `POKEBROS_SECURE_COOKIES=1` and bind the app to `127.0.0.1` if the proxy runs
on the same PC. Forward the HTTPS proxy's port instead of exposing port 8000.

## Screens and accounts

- `/`: trainer welcome screen. Sign in with your gamertag and six-character code.
  Successful sign-in opens your adventure and starter selection. The guide is available
  before and after sign-in.
- `/admin`: administrator sign-in and home, with links to Your bros, Pokédex, NPCs and Chapters.
- `/admin/bros`: **Your bros**. Create a trainer by entering a gamertag; a random
  six-character code appears and stays visible in the roster. Codes are
  case-insensitive. Share each code privately. The key button replaces a code and
  ends that trainer's sessions. The power button disables or restores access.
- `/pokedex`: the **Pokédex**, available to every signed-in trainer. Search by name or Pokédex number,
  filter by type or generation, and sort by number, name or base stat total.
  Select a card for stats, abilities, size, evolutions and other supported forms.
  **Level-up moves** lists every Generation 4 level-up move for that species or form,
  ordered by required level. Each card shows the level, effect, type, Physical/Special/Status
  category, base PP, power and accuracy. This uses the same data as Edit Pokémon;
  moves become available there when your partner reaches the required level.
  Move details are saved with the catalogue for offline browsing. Older saved
  catalogues need one online refresh to include them.
  Results have 24 entries per page; search filters and page numbers stay in the URL.
  Cards and detail panels use the same idle animations as the party. Open it online
  once to save the catalogue for offline browsing; signing out clears this copy.
  The compact heading matches My party and Pokébox. This route has no gift QR
  or starter printing controls, including when signed in as an administrator.
- `/admin/pokemon`: the admin entry to the same **Pokédex**, with gift QR controls in Pokémon detail modals.
- `/admin/npcs`: configure names and front, back and avatar artwork for the thirteen NPCs.
- `/admin/chapters`: play the animated story on the admin's screen.
- `/party`: choose your first partner, then view and manage your party.
- `/box`: store extra Pokémon and bring them into a free party slot.
- `/bag`: view your Pokécoin balance and owned medicines and Poké Balls.
- `/missions`: unlock, play and complete the rival battle.

Use **Make admin** (the shield beside an active trainer) to promote a bro. After
confirmation, their current sessions end and their existing code remains valid.
Choose **Use an access code** on the admin sign-in screen, or sign in on the
trainer screen and follow **Admin portal**. Admins can see access codes and manage
the roster. Admin rows cannot be disabled or demoted through the roster.

Admin routes work when opened directly or reloaded. Their data requires an active
admin session. The roster, QR issuance and NPC configuration APIs are admin-only;
the Pokémon catalogue API permits any active trainer session and contains no QR tokens. The application
and in-product guide use English; chapter story playback uses Dutch.

## Story chapters

Chapters unlock in order for the whole adventure: **Prologue → Chapter 1 → Chapter 2 → Chapter 3 → Chapter 4**. Locked cards show only their number and unlock requirement, hiding story titles, artwork and details. Choose **Begin hoofdstuk 1** in the untimed prologue to complete it. Later chapters complete after their final dialogue; closing early does not unlock the next chapter. Completion is stored on the server, shared by all admins and survives refreshes and restarts. A failed save leaves the final scene and music playing with **Opnieuw opslaan** to retry. **Reset adventure** clears these unlocks. Existing adventures without recorded completion begin at the prologue; their saved partners are preserved for replay.

Open **Chapters** from Admin home or the admin navigation. Playback stays on the
admin's screen and does not interrupt trainers. The full-screen player has animated
character entrances, local Pokémon idle sprites, dialogue with the speaker's avatar
on the left, and a smooth countdown bar. Dialogue advances automatically after
**10 seconds**. Click or tap the dialogue panel or **Verder**, or press **Enter**
or **Space**, to advance sooner. Each new line gets a fresh countdown. Starter
scans, partner saves and the Pokéball opening animation must finish before you
can continue. Advancing the final line completes the chapter and saves its unlock.
The stories, captions, playback controls,
countdown and playback errors are in Dutch. **Sluiten** (the cross) or Escape exits.
When only the dialogue changes, the stage, artwork and ongoing animations stay in
place. Space is reserved for the dialogue so different line lengths do not move
the stage. Reduced motion simplifies decorative effects while keeping the dialogue
and countdown.

- **Prologue — Het avontuur wacht:** a full-screen title with a gently floating
  Pokéball, ambient effects and looping music. It waits for **Begin hoofdstuk 1**,
  with no automatic countdown. Select its song in Admin → Music; the default is
  Diamond/Pearl Trainer. Closing the player stops the music.
- **Chapter 1 — Onze eerste partners:** the configurable Professor introduces the
  world of Pokémon and teaches team management, natures, abilities, moves, types,
  items and Poké Balls. The lessons use read-only party cards, move metadata pills,
  editor panels, type badges and the same item artwork as the game. Examples come
  from the actual Gen 4 data without creating Pokémon or spending supplies. Wild
  catching is described as a future feature; QR codes are the current gift flow.
  The Professor then calls every active bro (including admins) in a shuffled
  order fixed for that playback. The bro's front image is on the left, a mystery
  Pokéball on the right, and the Professor's avatar beside the invitation to scan.
  The ceremony waits without a timer until that bro confirms a starter QR scan on
  their own phone. A live authenticated event stream starts the shake immediately
  after the claim commits; the ball opens after 2.4 seconds, matching the phone's
  reveal. Normal network latency applies. Offline scans reveal only after the
  server confirms them on reconnect. The chapter also checks saved choices every
  second, even if the event stream appears connected. This recovers missed scans
  through HTTPS tunnels that buffer or do not support streaming. With a working
  connection, the fallback begins the reveal within about a second plus request
  time, without another scan or restarting the chapter. Returning to the chapter
  tab or reconnecting checks again immediately. Already chosen starters replay
  immediately on their turn, including boxed starters. Early scans are saved for
  the bro's turn. As the ball shakes, the trainer speaks a curious Dutch line;
  when it opens, they happily greet their Pokémon and look forward to the
  adventure. Both lines show that trainer's name and avatar on the left of the
  dialogue (initials if no avatar is uploaded). Each phase has eleven variants,
  assigned randomly per trainer once per playback, without repeating until all
  eleven are used. Live updates and resizing keep the same pair of lines.
  Replaying a chapter draws dialogue again without changing the saved partner.
  Newly added bros join on the next playback; disabled bros are
  skipped. No claim or QR code is consumed by replaying a reveal. The Professor
  notices the rival arriving at the end. The final stage stays in place and music
  keeps playing. Only the dialogue is replaced with **Volgend hoofdstuk** and
  **Terug naar hoofdstukken**. Next is disabled when no next chapter is available
  (after Chapter 4, or after Chapter 2 while waiting for rival mission wins), or the rival has no remaining starter to choose.
  Replays are started from the Chapters overview.
- **Chapter 2 — Een rivaal verschijnt:** uses the rival's name and artwork from
  **NPCs**. The rival talks about beginning an adventure and becoming Pokémon League
  Champion, then reveals a starter with a shaking/opening Poké Ball animation.
  Neither the dialogue nor the stage reveals its name or sprite before the ball opens.
  At that point the server randomly chooses a starter species no bro has selected
  as their first partner, counting inactive bros too. Later gifts do not count as
  first choices. If all twelve species have been chosen and the rival has no saved
  partner, this chapter is unavailable.

- **Chapter 3 — Even op adem komen:** unlocks after Chapter 2 is complete and every active bro, including admins, has won `rival-1` once. Disabled accounts do not block it. Losses and casual battles against the rival do not count. The locked card shows the group’s win count; progress is checked every five seconds, including the Chapter 2 ending. Once earned, this unlock persists even if new bros join. The configured nurse explains party recovery, cost, boxed partners and how to visit, with real party-card examples. Finishing the final dialogue unlocks the Pokémon Center for everyone and reveals Chapter 4. Closing early keeps both locked.
- **Chapter 4 — Goed voorbereid op pad:** the configured shopkeeper explains medicine, Balls, held items, evolution items, ownership limits, purchases and sales. Examples use the existing item sprites. Completing the dialogue unlocks the Poké Mart from Bag for everyone.

The rival's partner is saved at level 5, full HP and all IVs at 31, using the same
stats/moves system as trainers. It belongs to the rival, without a login account.
Replays show the entire story and reveal that same Pokémon; concurrent requests,
retries and server restarts never reroll or duplicate it. Exiting after the reveal
request has saved the choice keeps it. This does not consume a QR code or change
later trainer gift claims. The `npc_partners` table links the rival to their saved
Pokémon in `owned_pokemon` under the reserved owner `npc:rival`.

Starting a chapter refreshes its cast and needs a connection; **Refresh chapters** also
updates the overview. Saving the rival's choice needs a connection and offers Retry
if interrupted. A missing image uses a styled fallback. Chapter playback and starter
assignment APIs are admin-only and use the existing session and CSRF checks.

## Gift QR cards

Admins can open any Pokémon card in `/admin/pokemon`, including
supported alternate forms, and choose **Create gift QR** in the details modal.
Choose **Single-use** or **Reusable**, then **Create gift card**. The modal shows
the QR preview and **Print gift card**. Creating another gift issues a new code;
previously printed codes remain valid. Browsing the Pokédex does not create or
fetch QR codes, and no QR sections appear below its cards.
Printed gift cards hide the species and contain only an opaque token. There is no
battle or catch attempt when receiving a gift.

- A single-use gift can be claimed by one bro. Reprints share that one claim.
- A reusable gift can be claimed once by each bro. Scanning the same code again
  shows the Pokémon already received without adding another. New codes can give
  additional Pokémon, including more of a species the bro already owns.
- After choosing a starter, trainers use **Scan QR** in the bottom bar from `/party` or `/box`.
  A gift fills an available party slot; when the party has six Pokémon, it goes
  to the Pokébox. The reveal tells the bro where the Pokémon was saved.
- A gift for one of the twelve starters can also be a bro's first partner.
  Other gifts require choosing a starter first; a rejected claim does not consume
  the gift. Previously printed starter cards still work with their original rules.
- Gift scans can be saved offline and confirmed on reconnection. One pending
  scan is saved at a time, and it does not reserve a single-use code.

**Battle QR** is planned for a later update: scanning one will start a battle and
offer a catch attempt. It is not available yet. Gift and future battle codes have
distinct types, and the gift claim path cannot award a battle-code Pokémon.

## Mystery starters and printing

The first partner comes from one of the twelve Grass, Fire and Water starters
from Generations 1–4. Open a starter's detail in **Admin → Pokémon**, then choose
**Create gift QR** for an individual starter, or use **Print starter cards** to
create all twelve first-partner cards at once.

- **Single-use** (default): one bro can claim the code. Photocopies and reprints of
  that same code share its one claim. Generate a new code for another claim.
- **Reusable starter card**: multiple bros can choose the same starter. Each bro
  still chooses only one first partner. After that, they can receive additional
  Pokémon through gift codes, including gifts containing starter species.

Generate cards, then use the print button. The separate print sheet has no
Pokémon names, pictures, types or Pokédex numbers; the QR contains only a random
token. The twelve-card print order is shuffled. A4 and Letter print six cards per
page at 100% scale. Printing extra copies from the same preview keeps the same
codes; generating another batch creates fresh codes. Keep a PDF if you want to
reprint a batch later. Codes and claims persist in the app database.

The bro chooses a paper card and taps **Scan QR** in the bottom bar. Use the rear camera,
**Scan a photo**, or paste the QR text from another reader. A confirmed claim plays
a shaking/opening Poké Ball reveal and saves the starter in the bro's party.
The first confirmed starter choice is final. Already-used single-use codes cannot be
claimed by another bro. Retrying the same successful scan returns the existing
partner without awarding a duplicate.

After choosing a starter, the party always holds **one to six Pokémon**. Move
Pokémon to the box and back using their card buttons. A full party sends future
arrivals to the box automatically. The shared server acquisition method supports
future rewards; there is no public endpoint for trainers to award themselves
arbitrary Pokémon.

## Phones and offline use

For offline/PWA use, start with `POKEBROS_HOT_RELOAD=0`. Development mode clears
the app's static service-worker caches so edits appear immediately; it leaves
account data and pending scans intact. See [Development](#development).

Pokébros is a mobile-first PWA. Use your browser's install menu
or Safari's **Share → Add to Home Screen**. Open your party online once on each
device so the app shell, local artwork and your own collection can be saved.

- Offline, view the last saved party and box. Moves and sign-in require a connection.
- You can save one gift or starter scan offline, but it is only claimed and revealed after
  reconnection. A saved scan does not reserve a single-use code. The server
  determines who claims it first. You can discard a pending scan before confirmation.
- Signing out removes the saved profile, collection and pending scan on that
  device. Offline sign-out also queues session revocation for reconnection.
- Admin tools need a connection. The service worker caches static assets only,
  never sessions, roster access codes, QR-code responses or other API data.
  The device stores its own collection and any pending QR token separately.

Live camera access and service workers need **HTTPS** on a phone; desktop
`localhost` is also supported by browsers. Use `npm run start:https` for a trusted
phone link, or serve the app behind your own HTTPS reverse proxy. HTTP access to a LAN IP can use the photo
upload fallback, but does not provide the install/offline features. See
[camera security requirements](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
and [service worker setup](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers).
Camera permission and installation UI depend on the browser. Browser storage
must be available and may be cleared by the user or operating system.

## Pokémon scope

The catalogue contains exactly **493 base species**, from Bulbasaur through Arceus:
Kanto, Johto, Hoenn and Sinnoh (Generations 1–4), including Diamond/Pearl.
Generation 5 and later species, evolutions and forms are excluded. Types, stats
and abilities reflect Generation 4, including Electric/Ghost appliance Rotom,
Normal-type Clefairy and Levitate Gengar. There are no Fairy types, hidden
abilities, Mega Evolutions or regional forms.

**Include forms** adds 37 alternate entries (530 entries total), including
Castform's weather forms, Deoxys's alternate forms, Rotom's appliances,
Giratina-Origin, Shaymin-Sky and the Generation 4 Arceus types.
The local icon atlas contains only the supported species and forms. All Pokémon
data and artwork are served locally; startup and browsing require no external API.

## Storage and configuration

Accounts, hashed session tokens, sign-in throttles, gift/starter codes and claims, and
each bro's party/box live in `var/accounts.db`.
The accompanying `var/accounts.db.key` encrypts the copies of trainer codes shown
to admins. Sign-in credentials are hashed with salted scrypt; codes are also
encrypted with AES-256-GCM. The entire `var/` directory is excluded from Git.
Keep the database and key together, with access restricted to the server operator.
Stop the app before copying the database, its WAL files and its key for backup,
or use a SQLite-aware backup. Never discard or replace an existing key.

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `POKEBROS_PORT` | `8000` | HTTP port (`PORT` is also accepted). |
| `POKEBROS_HOST` | `0.0.0.0` | Accept connections on all IPv4 interfaces. Set `127.0.0.1` for local-only access. |
| `POKEBROS_DB` | `var/accounts.db` | Database path, absolute or relative to this app. |
| `POKEBROS_SECURE_COOKIES` | unset | Set `1` when serving over HTTPS through a proxy. |
| `POKEBROS_CLOUDFLARED` | verified binary in `var/bin` | Optional full path to an existing connector for `start:https`. |
| `POKEBROS_HOT_RELOAD` | enabled | Set `0` to disable file watching and browser reloads, and enable normal offline/PWA caching. |

Use the same database setting for the server and admin command. Sessions last
eight hours and use HttpOnly, SameSite=Strict cookies. For HTTPS deployment, keep
the app behind a reverse proxy that preserves the original Host header, enable
secure cookies, and prevent direct public access to the HTTP listener. Proxy
headers are not trusted; clients behind a proxy share its IP sign-in allowance.
`start:https` sets the private listener and secure cookies automatically, ignoring
`POKEBROS_HOST` so the HTTP backend stays on loopback.

## Import accounts from the earlier portal

Stop the old portal and the new app, then, from this directory:

```sh
npm run import-accounts -- /absolute/path/to/config/trainer-portal.db
```

Keep the source's `.key` file beside its database. The importer takes a consistent
SQLite snapshot, preserves codes, roles and sessions, copies the key and leaves
the source unchanged. It refuses to overwrite an existing destination. The
existing API/cookie path is retained so imported sessions continue to work on
the same origin. Legacy trainer passwords, if any, are converted into codes on
first use; find them in the roster. Admin passwords are preserved.

## Development

Both `npm start` and `npm run start:https` enable live reload by default:

- Changes in `public/` refresh assets and reload open browser tabs, including phones.
- Changes in `server.mjs`, `src/`, `data/`, `vendor/` or `tools/app-worker.mjs` restart only the
  app worker and then refresh browsers. The HTTPS tunnel and its URL stay running.
- If a backend edit fails to start, the terminal shows the error. Correct the file
  and save again to restart. Accounts, sessions, Pokémon and gift codes stay in SQLite.
- Files in `var/`, tests, documentation and the Showdown reference source do not
  trigger reloads. Changes to launcher tools require a full stop/start.
- Music HTTP tests create and remove songs in an isolated app copy, so running
  tests does not add temporary tracks to the game or refresh connected players.
- Tabs check for updates every 1.5 seconds while visible. Returning to a background
  tab checks immediately. A refresh resets any unfinished form on that page.
- Development mode unregisters only the app's service worker and clears its static
  caches. Existing collection snapshots, pending scans and account cookies remain.
  To test installation/offline behavior, disable live reload before starting:

```powershell
$env:POKEBROS_HOT_RELOAD = '0'
npm run start:https
```

Remove that environment variable or set it to `1` to enable live reload again.
Use **Ctrl+C** in the launcher terminal to stop the worker, watcher and HTTPS
tunnel. The port becomes available for the next start. The directly invoked
`node server.mjs` remains a simple server without file watching.

```sh
npm test
```

Tests cover accounts and roles, code persistence and regeneration, authorization,
imports, catalogue boundaries, competing and repeated starter and gift claims, both code
modes, party/box limits and ownership, QR encoding/decoding, offline asset coverage,
static routes and running the app from an isolated copy with no Showdown files or
installed packages.

Edit `public/portal/portal.js` for screens and the trainer guide,
`public/portal/pokemon-finder.js` for the Pokédex, and `public/portal/portal.css`
for shared styling. Starter scanning, reveals and collections live in
`public/portal/adventure.js` and `adventure.css`; QR printing lives in
`starter-print.js` and `print.css`. Reuse the navy, gold and teal tokens, responsive panels and reduced
motion support. Live reload handles saves during development. For non-development
deployments, restart after editing and increment the cache version in `public/sw.js`
when changing cached frontend assets.
Installed clients activate an updated worker after all old app tabs/windows close.
QR libraries and their licenses are vendored under `public/vendor/`; scanning and
printing do not contact a CDN or need a package installation.

`data/pokemon-gen4.json` is a checked-in snapshot extracted from Showdown's Gen 4
data. Runtime code reads only this file. Source extraction tools live outside this
app, in the reference checkout's `tools/export-pokebros-pokedex.cjs` and
`tools/export-pokebros-icons.ps1`. They are optional maintainer tools and are never
part of app startup or testing. Data provenance and attribution are in
`data/SOURCES.md` and `public/portal/assets/pokemon-icons-SOURCES.txt`.

## Pokémon Center

Completing Chapter 3 unlocks **Pokémon Center** on **My party** for every bro. The nurse uses the name, front image and avatar configured in Admin → NPCs. A visit costs **1 Pokécoin total**, restoring the full active party: HP, PP, status and fainted partners. It never affects boxed Pokémon, levels, moves, held items or bag supplies. Move a boxed partner into the party before a visit if needed. No selection of individual partners is offered, and an already fully rested party is not charged. An empty party, insufficient funds or an active battle blocks a visit.

Healing needs a connection. The server commits the party changes, coin deduction and UUID receipt together. **Check and retry visit** recovers an unconfirmed visit after a lost response or reload without spending again or healing later damage. Receipt keys include the account and adventure version. Reset clears receipts, chapter completions and the group milestone, locking both services again while preserving NPC configuration and music. Existing chapter completions are migrated without losing progress. Open party and bag pages pick up newly unlocked services within 15 seconds, or immediately on re-entry.

## Shop

After Chapter 4 is completed, Bag shows **Poké Mart**, linking to the SPA route `/shop`. Before completion, direct visits show a locked screen and the server rejects buying and selling, including for admins. Trainers can buy and sell 13 medicines and
all 210 standard Gen 1–4 items from Showdown, with category filters, search,
and 24 items per page. Prices use the small Pokébros coin economy: Potion and
Poké Ball 2, Great Ball 4, Ultra Ball 6; other prices are shown per item.
Sell prices are half the buying price. Quantity, inventory and balance are
validated and committed together on the server. UUID receipts make lost-response
retries safe. Trading pauses during active battles. A previously visited shop
is readable offline; transactions always require a connection.

Configure **Shopkeeper** in Admin → NPCs using the existing name and front/back/avatar
editor. The shop shows their front image, avatar and name. NPC settings survive resets.

In a party or box Pokémon's **Use item** panel, give or take a held item. Swapping
returns the old item to the bag. Equipped items cannot be sold. Battle items use
the bundled Gen 4 engine; consumed berries and other single-use held items remain
consumed after battle, including forfeits. Held-item changes are blocked during
battles. Stones and trade-evolution items can also be consumed in **Evolution**.
Balls await wild encounters; breeding and fossil revival are not implemented.
Their items remain collectible and holdable.

Item metadata lives in `data/items-gen4.json`, exported with
`node tools/export-pokebros-items.cjs` from the reference repository. Prices and
medicine rules live in `src/items.mjs`. Runtime needs no reference checkout.
To rebuild the original pixel item atlas, run `node tools/export-pokebros-items.mjs`
and `powershell -ExecutionPolicy Bypass -File tools/export-pokebros-items.ps1`
from that repository. These are maintainer-only asset tools. See
`public/portal/assets/items-SOURCES.txt` for graphics provenance.

### One-copy battle held items

A trainer may own one of **each** item with a held battle effect (for example
Leftovers, Metal Coat, healing/status/stat berries, weather rocks and Choice items).
The total includes bag stock and items held by every Pokémon in both party and
box, even fainted partners. Different item types each have their own limit.
Shop purchases and admin gifts enforce this in their transaction; retrying a
completed request still returns its original receipt. Once a copy is sold or
consumed, another can be acquired. Transfers, equipping and taking back an item
do not create a new copy. At battle end, extra copies obtained through item
transfers are not retained and the battle log explains the limit.

Balls, medicine, evolution-only items (including Thunder Stones), fossils, Mail
and berries with no held battle effect have no ownership cap; the existing
999-per-transaction input limit still applies. Hybrid items such as Metal Coat,
King's Rock and Razor Claw are capped because they also have battle effects.
The export records `battleHeld` from Gen 4 item effects, including weather/move
duration effects implemented outside the item callbacks; runtime `maxOwned`
comes from that flag. The inventory API includes `ownedQuantity` and
`heldQuantity` so the shop and admin gift form show the same authoritative count.
