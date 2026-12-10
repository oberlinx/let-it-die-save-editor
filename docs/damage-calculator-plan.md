# Damage calculator plan

The formula itself is in [damage-formula.md](damage-formula.md). This file is the plan for the calculator tab.

## Status

Built: **Tools > Damage** (`src/js/40-damage-decal-script.js`, `41-damage-engine.js`, `42-damage-tab.js`).

- Every step in the build order below is in: the decal type table (`DMG_SCRIPT_TYPES`, `DMG_NATIVE_TYPES`,
  `DMG_NODMG_TYPES`), totals, per-hit rates, crit, one-shot buffs, on-hit adds, active/inactive states with the
  condition inputs, target decal slots with the defender-side effects, and each decal's share.
- `node tools/damage-test.js` (also run by `tools/run-tests.js`) fails if a `master_skill` type isn't sorted into one
  of the three lists, checks `CalcPartParam` against the table in the formula doc, and makes one hit per fighter.
- Four Horsemen targets: their table stats and fixed gear, per-weapon rates, hard-damage window and soft cap.
- Screamer target: a generated zombie with the gear you pick (some armour has negative shot resistance, e.g. DIY -5% each) and the floor's defence scale. Checked against hits in game.
- Checked against a logged game session (2026-12-07, 221 hits replayed through the engine, 219 exact; the other two hit mushroom beasts, which aren't a target here). Fixes from it: a move's own element (master_atk_scale_atkattr), the FireFly's _FF_ shots, the M2G-87 headshot per bullet, flail counter hits (+40%), a target spinning a flail (shots ×0.5), and burn ticks from the actual hit (crit included).
- Fighter build vetted end to end against the same session: the fighter rebuilt from its server data (decals, mastery, death count) plus the logged gear, research and HP. Decal output matched the game on every damage field at all 213 logged moments (apart from a known game quirk and stale durability records), and 216 of 219 hits gave the exact damage (the other 3 were durability timing in the log). Fixes from it: an empty hand is the fist part (punches use its total, not the bare body), bare-body moves (jump attack, drop kick, stomp, back grab) use the naked total with no weapon rates, defence includes the bare 30, the arm total is one truncation, and the Female Gunman armour-piercing shot (×2) is now an option.
- Not covered yet: chance-based decal bonuses (Home Run, Strike, Bean Ball, no-damage
  chance), gun projectile attack IDs (guns use a plain ×1.0 hit), the Hell-floor faction bonus, and armour edits in
  the calculator (armour comes from the save as is).

The calculator is a new tab in the Tools group of this save editor. It works on the loaded save and never writes to it.

## Fighters from the save

The fighter picker lists every fighter in the loaded save's freezer (`SAVE.soul.chrs`), the same list as the
Fighters tab. The fighter in a run is marked ★. Dead and kidnapped fighters are listed but tagged. Picking one
fills in:

| From the save | Used for |
|---|---|
| Class, grade, limit break | decal slot count, stat caps |
| Six stats (`bodylvl`) | HP, STR, DEX, VIT, LUK in Steps 1 and 2 |
| Equipped weapons (`armslots`, the held one in each hand) with level and durability | weapon attack (`CalcPartParam`, durability line), element split, faction, `grdscl`, `grgscl` |
| Equipped armour (`eqpts` head, body, legs) with level and durability | defence, faction counts, armour-set pieces |
| Equipped decals (`eqskls`) | decal slots |
| Account weapon mastery (`SAVE.soul.mstlvl`) | mastery attack bonus, rage-move mastery rate |
| Account research levels | research attack and defence adds |
| Total deaths (play log `total_died_cnt`) | `ATKUP_DEFUP_D` |
| Current run's floor | `TOHEAVEN`, Hater floor scaling (editable) |

- **Weapon and move:** the weapon and move pickers start on the fighter's held weapon. The other weapons in
  their quick slots are one click away.
- **Edits are a what-if:** everything can be changed in the calculator without touching the save.
- **Custom fighter:** a "Custom" entry starts from a blank fighter for theorycrafting. It uses the same rules for
  slots and owned decals.
- **No save loaded:** the tab says to load a save first, since decals are limited to the account's own.

## Decal slots

### How many slots

- The count is the same one the Fighters tab already shows:
  - `master_body_detail.skill_slots` for the fighter's class, grade and limit break
  - plus any bought slots (`bodylvl.skill`)
  - Grade 1 has 1 slot and the top grades have up to 9.
- Slots have no types. They are just numbered 1 to N, so any decal fits any slot.
- The calculator reuses `skillSlotCount()` and `fighterTotals()` from `09-fighters-data.js`.

### Filling them

- **From the save:**
  - Picking a fighter fills the slots from `chr.eqskls`, in slot order.
  - Editing the slots in the calculator doesn't change the save. It's a what-if.
- **Custom fighter:** start with empty slots. The slot count follows the class, grade and limit break you
  pick, the same way it does for a real fighter.
- **Adding a decal:** the same search box and `decalIcon()` chips as the Fighters tab (`wireAutocomplete(…, 'skl', …)`).
- **Icons:** every decal shows its in-game icon via `decalIcon()`, the same embedded sprite sheet the Decals,
  Fighters and Stews tabs use. It works offline, and a premium decal shares its normal version's icon. The
  icon appears in the slot chips, the search dropdown, and each decal's row in the damage breakdown.
  Weapons and armour in the calculator use `partIcon()` the same way.
- **Which decals are offered (decided):** only decals the account has.
  - Normal and premium decals are both offered. An ID ending in `_P` is the premium version.
  - "Has" means a count above 0 in the decal stock (`SAVE.soul.psskls`, `{id, cnt}`), or already equipped on
    the fighter being used. Equipped decals leave the stock, so the second rule keeps the fighter's own
    decals in the list.
  - The PS-only filter from the Decals tab applies here too.
- **Rules:**
  - The same decal ID can't be added twice, which matches the Fighters tab.
  - **Slot limit (decided):** no more decals than the fighter has slots. The add button disappears when the
    slots are full, and the search says "All N decal slots are full", as on the Fighters tab.
  - Different decals of the same type are allowed. The game's script has no same-type block, and their values
    add (see Stacking).
- **Over the limit in the save:** a save that already has more decals than slots (an edited save) loads only
  the first N, in slot order, and says which were left out.

### What each slot shows

Each chip shows the decal's name and one of three states:

| State | Meaning | Example |
|---|---|---|
| Active | its condition is met in the current setup | Machete Attack Up with a Machete in hand |
| Inactive | it applies to damage, but its condition isn't met | HP Full Attack Up with the HP toggle off |
| No effect on damage | it only changes money, stamina, eat speed, and so on | Money Up |

- **Where the states come from:** the game's own `BrgCommonPawn_CustomChara.IsEnableEqSkill`. It has 154
  cases, and the game uses it to grey out decal icons in battle. The calculator follows the same conditions.
- **Breakdown:** each active decal shows how much it adds. That's the damage with the decal minus the damage
  without it, so you can see which slots are pulling their weight.

### Decal effects the engine needs

The 368 decals use 251 types. Every type falls into one of these groups. Each group plugs into one step of the
formula, so the engine is a lookup table, not 251 special cases.

| Group | Where it applies | Examples |
|---|---|---|
| Totals: attack, defence, HP, stats | before Step 1 (`Total`) | `ATKUP`, `DEFUP`, `FIGHTER_STATUP`, `STRENGTHEN_BODY` |
| Conditional totals | before Step 1 | `ATKDEFUP_HPMAX`, `ATKDEFUP_HPLOW`, `TOHEAVEN`, `ATKUP_DEFUP_D` |
| Per-hit faction, element and weapon rates | Step 1 AdjustRate | `MIL_UP`, `ATKDEFUP_SLASH`, `MACHETE_ATK_UP`, weapon sets |
| One-shot buffs | Step 1 AdjustRate | `JUST_GUARD_ATK_UP`, `FINAL_BLOW`, Knife/Revolver dodge bonus |
| Crit chance and crit damage | Step 1 CritRate | `CRIUP`, `CRI_ATKUP`, `E_BURST` |
| Added on the hit | Step 2 item 6 | `LESDMG_STEALTH`, `WDMG_DOWN`, `DMGUP_ELIFELOW`, payback |
| Headshot and rage moves | Step 2 item 4, rage rate | `HEADSHOTUP`, `RAGE_SPDUP_ATKUP_K7`, Sniper/Sword sets |
| Defender side (the target's decals) | Step 2 and guard | `DEFUP`, `RESISTUP_*`, `GUARD_HEADSHOT`, `PHOENIX`, `SANDBAG` |
| No effect on damage | not used | money, EXP, stamina, eat speed, durability |

- **Table file:** the first build step writes the full type table, `type → group, fields, values used,
  condition`, as a data file. It's checked against the native list (172 types) and the script `switch` in
  `GetSkillStatus`. A test fails if any DB type is left out.
- **Stacking:** percentage boosts are all taken from the same pre-decal `Total` and added, then truncated
  one by one. So two +15% decals give +30%, not ×1.3225.
- **Caps:** after each decal, cap the four `master_skill_group` sums: To Heaven 45%, deaths 42%, no-damage 30,
  payback 20%.
- **Set tiers:** armour-set decals use the 1, 2 or 3 piece value. The tiers replace each other; they don't add.
- **Who can use them:**
  - Enemy-only decals (`GUARD_HEADSHOT`, `PHOENIX`, `ANTI_MSR_*`, `*_FORTGUARD`) are shown on your fighter as
    "Enemy fighters only" and do nothing there.
  - Player-only decals (`ATKUP_DEFUP_D`, `ASSAULT_ATKUP_WOT`) do nothing on a Hater.

### Conditions: from gear vs. toggles

Most conditions come straight from the fighter's gear and need no input:
- weapon type in each hand and two-handed grip
- each weapon's element split
- armour faction counts (3+ pieces)
- armour series pieces for the set decals
- military gun equipped

The rest need an input. An input only appears when an equipped decal needs it, so the panel stays short.

| Input | Used by |
|---|---|
| Current HP: full / % | `ATKDEFUP_HPMAX`, `NATURALHEAL_…`, `ATKDEFUP_HPLOW`, Assault Rifle set |
| Floor number | `TOHEAVEN` |
| Total deaths (from the save) | `ATKUP_DEFUP_D` |
| Enemies targeting you | `ATKUPSURROUNDENEMY` |
| Just guarded / provoked / dodged before this hit | `JUST_GUARD_ATK_UP`, `FINAL_BLOW`, Beam Machete, Knife/Revolver sets |
| Kills without taking damage | `ATKUP_NODMG` |
| Target HP % | `DMGUP_ELIFELOW` (≥ 70%) |
| Target level vs. yours | `ATKUP_ANTI_HIGHLV` |
| Stealth backstab / stomp | `LESDMG_STEALTH`, `LESDMGFALL_…`, `DISCOUNT_ALL_NMH`, `WDMG_DOWN` |
| Shot distance | `ZERO_POSITION_SHOT_WOT`, Revolver/Rocket sets, out-of-range shooting |
| Payback pool | `ATK_CHARGED`, Battle Axe set |
| Fort assault (attack or defence) | Fort decals |
| Chance-based bonuses: on / average / off | Home Run, Bowling, Pitching Machine sets, no-damage chance |

Two inputs fill in from the save where they can: total deaths, and the floor of the current run.

### Target decals

- When the target is a Hater (or a fighter from your own freezer), the target panel gets its own decal slots,
  filled from the Hater's stored decal list.
- Only defender-side effects apply to the damage you deal:
  - defence and resistance adds
  - headshot guard
  - Phoenix
  - Sandbag
  - down-damage decals
- Haters' attack decals are shown but don't change the result, until a "damage you take" mode is added.

### Layout

```
Attacker card
  Fighter, weapon, move, stats (as in the mockup)
  Decal slots  [ chip ][ chip ][ chip ][ + ][ + ]   5 / 6 used
  Decal conditions (only the inputs the equipped decals need)
Target card
  Enemy preset, defence, VIT, resistance
  Decal slots (Haters only)
Situation toggles
Result
  Damage per hit, per move, crit chance, hits to kill
  Step list, with each active decal's share under the step it changes
```

### Build order

1. Write the decal type table and a test that it covers every `master_skill.type`.
2. Add the totals group (attack, defence, stats), with the caps and the set tiers.
3. Add the per-hit rates, crit, AdjustRate one-shots and the on-hit adds.
4. Add the active/inactive states (`IsEnableEqSkill` conditions) and the condition inputs.
5. Add the target decal slots and the defender-side effects.
6. Show each decal's share in the breakdown.
