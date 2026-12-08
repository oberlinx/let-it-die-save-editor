# Editor source

The editor ships as one self-contained `index.html` in the repo root, so it works offline, from disk and on GitHub Pages. That file is **built** from the pieces in this folder. Edit the pieces, never `index.html` directly.

## Build

```
node build.js            # writes index.html from src/
node build.js --check    # fails if index.html doesn't match src/ (run before committing)
```

You need [Node.js](https://nodejs.org/) (any current version). The build only stitches files together: no minifying and no reformatting, so `index.html` is exactly the source, concatenated.

## Tests

Double-click `run-tests.cmd` in the repo folder, or run:

```
node tools/run-tests.js
```

It runs every test against your own saves and writes a report to `test-reports/latest.md` (plus a dated copy). Saves are only read, never changed.

1. **Build check:** `index.html` matches the `src/` files.
2. **Level known research checks:** `node tools/research-tiers-test.js`: chains from masters.db, then on a few saves (analyzed blueprints and PlayStation saves first) every slot × every tier and Uncap level, with and without PS-only: targets reached, nothing lowered, nothing outside a known chain added, unrevealed blueprints untouched, markers settled, the preview's Funshots and Research done equal to applying it, the name filter, every Include (chain length) choice against "All" (left-out chains untouched, the rest identical, the note agreeing), download and reload. Then a modded masters.db made in memory: an added tier with a +9 max, a tier inserted mid-chain, a loop, a dangling link and a two-Uncap chain. `LID_MASTERS` overrides the masters.db path.
2. **R&D checks:** `node tools/rnd-test.js`: the two cost rows in `docs/rnd-tracker-plan.md`, every table row gives whole counts, and totals on a few saves nest the way the scopes do without changing the save.
3. **Round trip:** each save is loaded through the built `index.html` (in Node, with a stand-in page) and, with no edits, Download must write it back exactly as loaded, and the `.sav` it writes must read back the same. A failure names the first field that changed. The one change made on purpose (the defense lineup's copies of each defender's grade, class and level brought in step with the fighter) is expected.
4. **Save check:** the editor's Save check runs on each save, and the report groups its problems and warnings by kind, with the saves each one appeared in.
5. **Edit tests:** the main edits are made on a sample of saves the way their buttons do: floor move, Lock boss floors (Don, every remaining floor), removing pre-planned floors, End the run, Max everything safe, Max all fighters, every Save check fix button, and Clone (pairs of saves from different accounts). Each edited save must download, write and read back as a `.sav`, and load into the editor again. It fails if the edit didn't take, or if the Save check finds a problem or warning the save didn't have before. Rolls are random, so run again to see if a failure repeats. Scenarios are in `tools/lib/edit-scenarios.js`.
6. **Tab tests:** one edit on each tab, made in a hidden Microsoft Edge or Chrome by clicking the tab's own buttons: Research (Max all, every slot; Level known research: Include note and preview agree, changing Include closes the preview, Uncap +12 with preview, details, Confirm and Undo back to exactly before, then Tier 2, and Undo gone after another research edit; Include PS-only ticked only on PlayStation saves), Decals (Max all; give the missing r4 and r5 decals), Storage (deposit a weapon, clear the box), Rewards (send a weapon, send a Lost Bag, send 3 of a decal as 3 entries), Quests (take, complete and drop), Stamp Rally (a section all perfect), Jackals (reroll all), Dates (fix all), VIP (30-day Express Pass, free continues), Current Run (edit the carried Kill Coins, SPLithium and Bloodnium; refill the store purchases; both only on a saved run whose store isn't already full), Stews (stack the rarity), Layouts (copy a fighter's loadout onto another) and Fighters (add, delete). What the edit changed must read back exactly the same after the download is loaded again, the edit must have changed something, and the Save check mustn't find anything new. Scenarios are in `tools/lib/tab-scenarios.js`; the browser and the small local web server it uses are in `tools/lib/browser.js`. They need Edge or Chrome and Node 22 or newer; without them the report says the tab tests were skipped.

These prove the editor writes saves it can read back and check; they can't prove the game accepts them. [docs/in-game-status.md](../docs/in-game-status.md) lists what's been confirmed in the game.

The first run makes `tools/tests.config.json` with the masters.db and save folders it finds on your PC (the game's Content folder, your Desktop and Downloads). Edit it to test other saves; folders are searched `depth` levels deep for `.sav` files, and identical copies are tested once. `editSaves` sets how many saves get the edit tests (default 30, saves paused in a run first; `"all"` for every save, which takes a while), `clones` how many pairs are cloned (default 6), and `tabSaves` how many of the edit-tested saves also get the tab tests (default 10, about 20 seconds each; 0 skips them). Everything runs offline, since sql.js is built into `index.html`. You need Node 18 or newer.

**Sharing a report:** attach `test-reports/latest.md` in a Claude chat (type `@` and pick the file) and ask about the findings. The report names your save folders and fighters and stays on your PC unless you share it. The config, the cache and the reports are git-ignored.

To run only the round trip on particular saves: `node tools/roundtrip-test.js --masters <masters.db> <save.sav | folder> ...`. Keep test saves outside the repo; they hold account ids.

## How it fits together

`index.shell.html` is the page skeleton. Every `@@INCLUDE(path)@@` marker in it is replaced by the file at `src/<path>`. The JavaScript files are plain classic scripts that share one global scope, and they run **in the order they are listed in the shell**. That order matters: a file can only use top-level `const`/`let` values from files listed before it, at load time. Functions can be called from anywhere once everything has loaded.

| File | What it holds |
|---|---|
| `index.shell.html` | Page skeleton: header buttons, status bar, include markers |
| `vendor/` | sql.js 1.11.0 (`sql-wasm.js`, and its `.wasm` as base64), built into the page so it needs no network; MIT licence in `sql.js-LICENSE.txt` |
| `styles.css` | All CSS (the background image lives in `assets/background.jpg.b64`) |
| `data/templates.json` | Blank records the game uses for new entries (kept byte-for-byte) |
| `data/decal-atlas.json` | Which decal icon sits in which cell of the icon sprite sheet (`assets/decal-atlas.webp.b64`, included by `styles.css`); made by the let-it-die-model-viewer repo's tools |
| `data/icon-atlas.json` | The same for item icons: which material, mushroom, beast, blueprint, weapon and armour icon sits in which cell of the three sprite sheets (`assets/icon-items.webp.b64`, `icon-weapons.webp.b64`, `icon-armor.webp.b64`, plus `icon-mastery.webp.b64` for the weapon-type icons), and which pieces borrow another piece's icon; made by the let-it-die-model-viewer repo's tools |
| `data/damage-moves.json` | Every player attack ID found in the animation packages: hit type, hit windows, burn ticks and `master_atk_scale` values, for the Damage tab (a copy of `docs/attack-moves.json`) |
| `data/body-thumbs.json` | Face thumbnail (base64 WebP) per fighter model id, for the model picker; rendered by the let-it-die-model-viewer repo's tools |
| `js/01-core-state-and-tables.js` | File overview, global state, game constants and lookup tables |
| `js/02-save-codec.js` | `.sav` read/write: BRG header + zlib chunks |
| `js/03-load-adapter.js` | Raw save JSON → the editor's `SAVE` shape (works on a copy) |
| `js/04-save-writeback.js` | `SAVE` → game JSON, merged into a clone of the raw save |
| `js/05-masters-db-and-loading.js` | masters.db via sql.js, and `loadSaveFiles` |
| `js/06-names-session-factories.js` | Name lookups, search index, new-session reset, blank records |
| `js/07-tabs-and-render.js` | Tab list and `renderAll()` |
| `js/08-account.js` … `js/31-compare-and-copy.js` | One file per tab or feature (names say which) |
| `js/29-save-check.js` | The Save check rules and engine |
| `js/32-download-pipeline.js` | `{}`/`[]` shape restore, review diff, `buildDownloadRoot()` |
| `js/33-download-history.js` | Download history (IndexedDB) |
| `js/34-ui-pack.js`, `js/35-ui-pack-2.js` | Search, status bar, changes drawer, shortcuts, themes, tour, recent saves |
| `js/36-lucky-run.js` | "I'm feeling lucky" (Location tab): pool, ceilings, seeded plan, download step |
| `js/37-startup.js` | Start-up wiring (runs last) |
| `js/38-restroom.js` | Restroom (Account tab): size 1-6 and Release prisoners |
| `js/40-damage-decal-script.js` | The game's decal script (`GetSkillStatus`, `IsEnableEqSkill`) translated to JS. Generated by `tools/gen-decal-script.py`: don't edit by hand |
| `js/41-damage-engine.js` | Damage calculator engine: the formula in `docs/damage-formula.md` (fighter totals, decals, Step 1 and Step 2, targets) |
| `js/42-damage-tab.js` | Tools > Damage tab: fighter, weapons, decal slots, target, situation and the result. Never writes to the save |
| `js/43-rnd-costs.js` | R&D costs: the game's material and SPLithium formulas (`docs/rnd-costs.md`), totals per scope, filters, what is on hand, next steps, handing materials out in order, spare materials. No page code |
| `js/44-rnd-tab.js` | Items > R&D Materials tab: needed / on hand / missing per material, next steps, ranked pins, spare materials, CSV, sending missing materials |
| `js/45-rnd-actions.js` | R&D Materials save edits: materials straight into the Storage Box, finishing research steps (with the account counters and quest progress that go with them) |
| `js/46-research-tiers.js` | Research tab "Level known research" row: upgrade chains and tiers from masters.db (modded / added tiers included), the Include (chain length) choice with its note, the plan, preview with Show details, Confirm and one-step Undo |

## Rules worth keeping

- `RAW_SAV_ROOT` is the save exactly as loaded and must never be changed. Edits go to `SAVE`, and `buildDownloadRoot()` merges them into a **clone** of the raw save.
- Read limits and names from masters.db rather than hard-coding them.
- Wrap every `localStorage` / IndexedDB call in `try/catch`; storage is a convenience only.
- Save files with LF line endings (`.gitattributes` handles this in git; the build also tolerates CRLF).
