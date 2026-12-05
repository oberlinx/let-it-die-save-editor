# R&D material tracker plan

The cost formulas are in [rnd-costs.md](rnd-costs.md). This file is the plan for the tracker.

## Status

Built: **Items > R&D Materials** (`src/js/43-rnd-costs.js` sums, `44-rnd-tab.js` page, `45-rnd-actions.js` save
edits), with every scope, Part and Maker filters, the table and row details, next steps (ready or nearly, checked one
by one or ticked together), ranked pins with a shopping list view and its own CSV, spare materials, CSV, sending to the Reward Box or Storage Box, and
researching a step. `node tools/rnd-test.js` (also run by `tools/run-tests.js`) checks it.

Not built: "where to get it". Not tried in game: researching from the tab and sending to the Storage Box
([in-game-status.md](in-game-status.md)). Researching pays from the Death Bag first, then the Storage Box, as the game
does. Research is refused on a save paused in a run.

Besides the research entries, a research step from the tab updates:

- `playlog.base.total_research_cnt`: one per level.
- `playlog.money.total_use_spirit` (a string): the SPLithium paid.
- `playlog.base.shop_enable_equip_kind`: one per newly developed part.
- A taken quest of type `QUESTTP_PARTRANDD` (only `BODY_001`, "Build 4 different types of the ★6 equipment"): progress
  becomes the number of different parts of that rarity developed, up to the goal, and never goes down. The game's own
  handler (`BrgQuestManager.OnPartRandD`) works the same way. How the game builds the part list it counts wasn't traced,
  so different part ids are counted, which can't give more than "different types".

The first three were matched against changes between real saves. Edits on the Research tab move the first and third
too, but not the SPLithium total, since nothing is paid there. A player reports that large quantities in the Reward
Box work in game.

Costs match the in-game R&D screen for three steps, which settled the ×100 conversion
([rnd-costs.md](rnd-costs.md), "Checked in game").

## Goal

Say how many of each material is still needed to finish R&D on the items the account knows, how many are on hand,
and how many are missing. Only sending materials and researching a step change the save.

## Where it goes

A new **Materials** view for R&D, in the Items group next to Research. It recalculates from `SAVE`, so research or
storage edits made in the editor show up in it.

## Which research counts

A scope picker:

| Scope | Parts | Levels counted |
|---|---|---|
| Next step | those with a `LEVELUP`, `REMODEL`, `MAP` or `''` entry | just that level |
| Known parts | any part with a research entry | every level not yet `FINISHED` |
| **Known chains** (default) | known parts and the later tiers of their chains | every level not yet `FINISHED` |
| Everything | every part the Research tab allows | every level not yet `FINISHED` |

- **Include Uncap** switch, with Uncap shown as its own column. Uncap parts have 20 levels and make up most of the
  total on a developed account.
- Same part rules as the Research tab (`isResearchAllowed`): blueprint-less and blocklisted parts are left out, and
  PS-only parts unless asked for (on by default for a PS save).
- Unrevealed blueprints count like analysed ones, tagged. A switch can leave them out.

## Table

One row per material, with the game icon and name:

Needed | Normal | Uncap | In Storage | In current fighter's bag | **Missing**

- "On hand" is what the game counts: Storage Box plus the current fighter's Death Bag.
  Other fighters' bags and the Reward Box are shown as a note on the row, not subtracted.
- Sort by missing, needed, name or material family (the metal, fibre and so on in the id). Filter by name.
- "Missing only" switch.
- Totals line: materials still missing, SPLithium for the same scope.
- Opening a row lists the parts that need it and how many each level takes.

## Pinning parts

Pin parts (here or on the Research tab) to get a shopping list for just those, up to a chosen +n. Pins are ranked:
what is on hand goes to the top pin first. Kept in `localStorage`, never in the save.

## Later

- **Where to get it**: floors and sources per material, from `master_item.grp`, `master_floor_drop_gen` and
  `master_item_gen`. The model viewer's `tools/items.py` already works these out.

## Reward Box limit

**Native** (`0x1413144c0`, builds of 1 Dec): the "box full" flag is set when the number of **entries** is more than
`PRESENT_BOX_LIMIT` (50). The quantity inside an entry doesn't count. A player confirms the block is released at 50, and the editor warns from 51.

## Open points

- The on-hand rule and formulas come from the PC build. PS saves are assumed to match.
- Kill Coins, rank point and waiting time columns exist in the table. The R&D screen's price is SPLithium only, so
  they're ignored.
