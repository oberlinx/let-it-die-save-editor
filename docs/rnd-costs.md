# LET IT DIE R&D costs

What the Choku-Funsha R&D screen charges for each research level, read from the game itself.

Status of each part:

- **Confirmed**: read directly from decompiled script (`BrgGame.upk`).
- **Native**: C++ inside `BrgGame-Steam.exe`, read by disassembling the exe. Addresses are for the build dated 1 Dec
  (45,076,480 bytes).
- **Inferred**: deduced, not seen directly.

Three research steps have been compared with the in-game R&D screen and match (see "Checked in game").

## Data

`master_part_research` has one row per part (`ptid`):

- `mate1_id` .. `mate5_id`: up to five materials. These are `master_item` materials (`ITMT_...`) or mushrooms
  (`MSR_...`).
- `craft_mateN_num`, `craft_spirit`: cost of developing the part (raw level 1).
- `lvup_mateN_num`, `lvup_mateN_add_num`, `lvup_mateN_add_lv`: material cost of the later levels.
- `lvup_spirit`, `lvup_spirit_c`: SPLithium cost of the later levels.
- `buy_mateN_num`: not used by the R&D screen's formula.

A part's highest raw level is `master_part.reflvllmt` (5, or 20 for Uncap parts). `master_part.nextptid` links the
tiers of a chain.

## Material count

`BrgDatabase.GetPartResearchItemNum(create_lv, craft, lvup, add_lv, add_num)`, **Native** (`0x140fda0f0`).
`create_lv` is the raw level being researched (the `lvl` of the `LEVELUP`, `REMODEL` or `MAP` entry). **Confirmed**:
`BrgUIMenu_PartShop.UpdateResearchMaterialInfo` passes the research entry's level.

`craft`, `lvup` and `add_num` are the table's values times 100, as integers (see "Times 100" below). `add_lv` is a
plain level.

```
if create_lv <= 1:        n = craft / 100
elif create_lv < add_lv:  n = lvup / 100
else:                     n = (lvup + (create_lv - add_lv) * add_num) / 100      (integer division)
```

A material whose count comes to 0 is left off the list (**Native**, in the list builder at `0x1414cbdf0`).

`add_lv` is the level the extra amount **starts** from, then it grows every level. It is not "every N levels".
With `add_lv` 0, as on Uncap parts, `add_num` is a fraction per level: 0.26 gives 1 at level 4 and 5 at level 20.

## SPLithium

`BrgDatabase.GetPartResearchSpiritNum(create_lv, craft, lvup, add_lv, c)`, **Native** (`0x140fda290`, which calls
`0x140fccd70`). `craft` and `lvup` are the table's values; `c` is `lvup_spirit_c` times 100, as an integer. `add_lv`
is not used.

All in 64-bit integers, every division truncating:

```
if create_lv <= 1:   spl = craft
elif create_lv == 2: spl = lvup * c / 100
else:
    p = c
    for i in 0 .. create_lv - 3:
        p = p * c
        if i >= 5: p = p / 100
    if create_lv - 2 < 5: p = p * 100 ^ (5 - (create_lv - 2))
    spl = lvup * p / 10^12
```

This is `lvup * (c / 100) ^ (create_lv - 1)` in fixed point. Use the steps above, not a float power.

## Times 100

The table's decimals reach both functions as integers 100 times as large, **rounded to the nearest**. The conversion
hasn't been found in the exe; it was picked out by the in-game screen. Every decimal in the table has at most two
places, so this is simply the value in hundredths.

| Way of converting | Values that don't come out in exact hundredths | In game |
|---|---|---|
| 32-bit value, multiplied in 32-bit, truncated | `lvup_spirit_c` 1.05 → 104 | ruled out by Astaroth |
| 32-bit value, multiplied in 64-bit, truncated | 1.01 → 100, 1.05 → 104, 1.14 → 113, 1.55 → 154; material 0.11, 0.13, 0.21, 0.26 and others one short | ruled out by Astaroth and Combat Knife E |
| 64-bit value, multiplied in 64-bit, truncated | `lvup_spirit_c` 1.14 → 113 | ruled out by Hell Spike Crusher |
| **Rounded to the nearest** | none | **matches all three** |

The editor does this in `rndTimes100()` (`src/js/43-rnd-costs.js`).

## Checked in game

R&D screen of the PC build (5.0.7.0), 5 Dec 2026. Materials and SPLithium match for the first two; for the third the
SPLithium price was reported.

| Step | Materials (need / have) | SPLithium | Truncating would give |
|---|---|---|---|
| Astaroth (`PT_ARM_WP003_0H4`) +0 → +1 | Corinthian Bronze 4/16, Lignum Vitae 3/8, Reversal Metal 3/7, Candle Wolf Orange Metal 3/8, Candle Wolf Platinum Metal 2/11 | 252,000 | 249,600 from a 32-bit value |
| Combat Knife E, Uncap (`PT_ARM_WP002_005`) +11 → +12 | Chrome-Moly 2/16, Orichalcum 1/18, Aluminum Alloy 9048 2/20, War Ensemble Orange Metal 2/91, War Ensemble Platinum Metal 1/67 | 54,048 | 50,412 from a 32-bit value multiplied in 64-bit, without the Orichalcum and Platinum Metal |
| Hell Spike Crusher (`PT_ARM_WP054_0H1`) +0 → +1 | not reported | 90,060 | 89,270 |

## What the player has

`BrgUIMenu_PartShop.GetPossessionMaterialNum`, **Confirmed**: the Death Bag of the fighter being played plus the
Storage Box, for both materials and mushrooms. In the Storage Box only mushrooms in state 0 (not grilled) count. The
only mushrooms research asks for are the skill mushrooms `MSR_051` to `MSR_053`, which can't be grilled
(`master_mushroom.enable_roast` is off, and confirmed by a player), so grilling never affects an R&D count.
Other fighters' Death Bags and the Reward Box don't count.

The ten "have" figures above equal the save's Storage Box counts. A player has confirmed in game that materials in the
Death Bag count too.

Research is paid for and finished straight away (`AddResearchPart` deletes the materials and sets a wait time of 0,
**Confirmed**).

## In the save

`user_research` entries: `FINISHED` for each researched level; one `LEVELUP` at the next level of a part that isn't
maxed; `REMODEL` at level 1 on the next tier of a maxed part; `MAP` for an analysed blueprint and `''` for an
unrevealed one. See `src/js/11-research.js`.
