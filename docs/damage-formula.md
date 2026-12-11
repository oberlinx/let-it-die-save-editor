# LET IT DIE damage formula

Read from the game itself, not guessed. Most of the combat code is UnrealScript in
`BrgGame/CookedPCConsole/BrgGame.upk` (LZO-compressed, engine version 861, licensee 19).
The package was decompressed and its bytecode decompiled. Names below are the game's
own function and variable names.

Status of each part:

- **Confirmed**: read directly from decompiled script.
- **Native**: C++ inside `BrgGame-Steam.exe` (flag `FUNC_Native`), read by disassembling the exe.
  Addresses are for the build dated 1 Dec (45,076,480 bytes).
- **Inferred**: deduced from how the code uses it, not seen directly.

## Constants (`master_const_int`)

Loaded by `BrgDatabaseParam.DatabaseParamInit`. Confirmed.

| Constant | Game variable | Conversion | Value in masters.db |
|---|---|---|---|
| `DMG_STR_PER` | `mStrAdjustRate` | ÷ 1000 | 7500 → 7.5 |
| `DMG_DEX_PER` | `mDexAdjustRate` | ÷ 1000 | 7500 → 7.5 |
| `DMG_VIT_PER` | `mVitAdjustRate` | ÷ 1000 | 4000 → 4.0 |
| `DMG_DEF_CURVE` | `mDefenceCharacteristic` | as is | 500 |
| `DMG_ADJUST_PER` | `mFinalAttackAdjust` | ÷ 1000 | 900 → 0.9 |
| `BACKDMG_INC_PER` | `mBackDirAdjust` | ÷ 1000 | 1200 → 1.2 |
| `CRITICAL_PER_MAX` | `mCriticalMax` | as is | 50 |
| `CRITICAL_CURVE` | `mCriticalCharacteristic` | as is | 1200 |
| `COUNTER_CRITICAL_INC_PER` | `mCriticalCounterAdjust` | ÷ 1000 | 1500 → 1.5 |
| `STM_RUNOUT_CRITICAL_INC_PER` | `mCriticalTiredAdjust` | ÷ 1000 | 2000 → 2.0 |
| `BLIND_CRITICAL_INC_PER` | `mCriticalEyeDamageAdjust` | ÷ 1000 | 2000 → 2.0 |
| `JSTGUARD_CRITICAL_INC_PER` | `mCriticalFlipAdjust` | ÷ 1000 | 2000 → 2.0 |
| `DOWN_DAMAGE_DECREASE_RATE` | `mDownDamageDecreaseRate` | ÷ 1000 | 650 → 0.65 |
| `EVADE_DAMAGE_RATE` | `mAvoidDmgReductionRate` | ÷ 1000 | 800 → 0.8 |
| `NAKED_ATK` | `mNakedAtkPower` | as is | 10 |
| `NAKED_DEF` | `mNakedDefPower` | as is | 30 |

`DMG_LUK_PER` and `DMG_MLEVEL_PER` are in the database but `DatabaseParamInit` never reads them.

## Step 1: attack power (`BrgPawn_Base.CalcTakeAttackPower`)

Confirmed.

```
Atk = AttackPower × AdjustRate × StatusRate × MotionRate × RandRate × CritRate
      (capped at 2147483647, then truncated to int)
```

- **AttackPower** (`GetAttackPower`)
  - Fighters (`BrgCommonPawn_CustomChara.GetAttackPower`): the weapon arm's
    `mTotalStatus.ArmLAttackPower` / `ArmRAttackPower`, × `mBaseAtkUpScale` × charge rate × weapon
    power-up rate.
  - **An empty hand** holds the fist part `PT_ARM_WP000_001` (attack 10, blunt). Its total is
    `trunc((10 + blunt research) × (1 + bare-hand mastery))` plus decals, and a punch uses it like a
    weapon: the arm's element and faction decal rates apply. Logged: 10 + 4 research, mastery 20 (×4.7) = 65,
    with decals 117.
  - **Bare-body moves** use `NakedAtkPower` (`IsUseNakedAttackPower`): anything played from `KickAtkState`,
    `DropKickAtkState`, `BackAtkState` (the back grab, `BackDrop_01`-`06`), `JumpAtkState` (`JUMPATTACK` and
    its `JumpAttack_02` animation) or a non-weapon `StompAtkState` (`STOMP`, `STOMP_02`; the Stun Rod and
    Drill weapon stomps use the arm). `GetCurrentUseArm` then returns 2, so `GetWeaponSkillAtkUpRate`
    adds no weapon, element or faction rate. Logged: a jump attack with a War Ensemble weapon in hand had
    attack 66 (the naked total) and rate ×1, where that weapon's hits had ×1.5. `Back_01/02`, `Counter` and
    the throws were not traced to these states and use the arm.
  - `NakedAtkPower` = `trunc(NAKED_ATK × (1 + bare-hand mastery))` plus decals.
    **Game quirk:** `SkillStatusUpdateOnly` (run after taking or dealing damage and on aggro changes)
    rebuilds the totals without `MasterLevelStatusUpdate`, so until the next full update the bare body is
    10 + decals (logged: 14 instead of 66). The calculator shows the full value.
    For Rage moves it is also × the rage rate (see **Rage moves**, below).
  - Ordinary enemies: `mFinalAttackPower` = `NAKED_ATK` (10). Their damage comes from STR/DEX.
  - Projectiles copy the shooter's attack power when fired and use it here (see **Guns and other projectiles**).
  - Attacks with a fixed power (`bDirectPower`: not a weapon attack, or `FixedATK`) use that power, StatusRate 1,
    and can't crit.
- **StatusRate** = `GetAttackStr + GetAttackDex`
  - `GetAttackStr = (atk_scale.strrate / 100) × (1 + STR × 7.5 / 100)`
  - `GetAttackDex = (atk_scale.dexrate / 100) × (1 + DEX × 7.5 / 100)`
  - If the move has no `master_atk_scale` row, both rates default to 0.5.
- **MotionRate** = `master_atk_scale.scale / 100` for the move (`DbAttackID`), default 1.0.
- **RandRate** = `1 + Rand(50) × 0.001` → uniform 1.000–1.049.
- **CritRate** (`GetCriticalRate`): 1.0, or `1.5 + GetCriticalAtkUp()` on a critical hit.
- **AdjustRate** (fighters, `GetAttackPowerAdjustRate`): product of
  - master point `PlayerAtkUp` (always 1.0 offline),
  - out-of-range shooting decals, level-difference decals (`LevelCheckAttackUpArray`),
  - one-shot buffs: just-guard counter, provoke, after-dodge (PTARMTP_02 / PTARMTP_17), Beam Machete provoke,
  - surrounded-by-enemies decal,
  - `GetWeaponSkillAtkUpRate`: per-weapon-type decal boosts (Hammer, Machete, Sabre, …).
- **Trump card**: if a one-blow attack is primed, × `(100 + mTrumpCardUpRate) / 100`.

### Critical chance

```
LUK² = LUK × LUK
Crit% = 50 × LUK² / (1200 + LUK²)
```

Then × 1.5 if the target is attacking (counter), × 2.0 if the target is out of stamina,
× 2.0 if the target is blinded, × 2.0 if the target is reeling from a just guard.
Then + decal crit % (`GetCriticalPerAdd`: general, plus Yoyo / Crossbow / Sabre extras).
The roll is `Rand(100) < Crit%`.

- **Can't crit:** attacks with a fixed power (`bDirectPower`) never crit. Damage-over-time ticks can't
  crit either.
- **Can't be crit:** only a fighter wearing `SKLTP_NODMG_CRI` (`SKL_NODMG_CRI_P`) is immune to crits
  (`IsEnableCriticalDamage`). Every other target, bosses included, can be crit.

## Step 2: damage taken (`BrgPawn_Base.CalcDamage`)

Confirmed.

```
Def    = GetDefencePower() × (1 + VIT × 4.0 / 100)
Damage = Atk − Atk × Def / (500 + Def)
```

Then, in order:

1. × 1.2 if hit from behind (unless the damage type disables revisions).
2. × `mAvoidDmgReductionRate` while dodging, during the evade window.
3. × down-damage rate if the target is knocked down or getting up
   (fighters: the lower of the decal value and `DOWN_DAMAGE_DECREASE_RATE`).
4. × headshot rate R on a hit to `HeadJT` / `neckJT` (`AdjustAttackPowerParts`). See **Headshot**, below:
   only projectiles get a bonus, and how much depends on the weapon.
5. Target's `DamageRevision` (fighters): + human / non-human decal bonus, × fire reduction
   decal, × Fire Rod reduction decal, × Morning Star shot reduction: while a fighter spins its flail
   (`BrgAnimNotify_ShotDamageReduction`), a hit with any shot element is × `SHOT_DAMAGE_REDUCTION_FLAIL` 500 / 1000 = 0.5.
6. Attacker's `CauserDamageRevision` (fighters), all added on top of the current damage:
   skill-consume bonus, target HP high/low bonuses, backstab and stomp decals, two-handed decal,
   opposite-gender decal, damage charge, combo first/second-hit decals, Morning Star counter (a flail attack that
   lands while the target is attacking: + `FLAIL_COUNTER_DAMAGE_RATE` 40%),
   Archery stealth and distance, Home Run, Strike, Bean Ball, zero-range shooting.
7. × 0.9 (`DMG_ADJUST_PER`).
8. × `(1 − DamageDownRate)` from the target's mushroom effects (fighters only; see **Status ailments**, below).
9. If 0 ≤ damage < 1, it becomes 1.
10. **Elements**: for each element in the attack's split. The split is the move's own row in
    `master_atk_scale_atkattr` when it has one (`SetAttackAttributeUseAttackID`), otherwise the weapon's. About 115
    moves have their own: throws, backstabs, stomps, drop kicks and jump attacks are blunt; gun bashes are blunt;
    the M2G-87 shots and rage, the Assault Rifle rage (fire 50 / shot 50), the Ice Hockey rage puck (shot 100) and
    others have their own mix. Checked against 221 logged hits.
    For each element,
    `part = Damage × (split% / 100) × target resistance multiplier`. Final damage = sum of parts.
11. Final 0 < damage < 1 becomes 1, then truncated to int.

### Screamers (checked against hits in game, 2026-12-06)

A Screamer is a generated zombie, so it takes the fighter maths: defence from its armour × the floor's `zmbdefup` scale,
resistance `100 − armour resistance` per element. On floors 1-3 the scale is about ×0.01-0.05, so a Screamer there has almost no
defence. Some armour has **negative** resistance: D.O.D. ARMS pieces have `ATKATTR_SHOOT −5`, so each D.O.D. ARMS piece takes 5% more from shots
(105%, 110%, 115% with two or three pieces). Checked in game with a Mad Police +3 (DEX 684, no decals) on floor 1: plain hits of
181,446 and 186,964 and critical hits of 278,144 and 279,713 all fall inside the calculator's range for one D.O.D. ARMS piece (×1.05).
A counter does not change the damage; it only multiplies the crit chance by 1.5. The calculator cannot see a Screamer's gear, so
the Screamer target lets you pick it.

### Element resistance multiplier (`GetDeffecneAttributePower`)

- Fighters: `mTotalStatus.DefenceAttrParamArray[attr] / 100`. That value starts at 100 and is lowered by
  armour `master_part_defattr` and decals (see Native, below), so a fighter takes 100% minus their resistance.
- Ordinary enemies (`BrgPawn_NormalEnemyBase`): 0.5 for every element.
- Mid-bosses: their own `mAttackAttrRate[attr]` table.
- Beasts: immune to element 6, 1.0 for the rest.
- Default: 1.0.

Element index order: 1 Slash, 2 Blunt, 3 Shoot, 4 Fire, 5 Electric, 6 Poison. 1–3 confirmed by the native
research code (`Research_Slash/Blow/Shoot`); 4–6 inferred from script and the sketchbook enum order.

### Defence

- Fighters: `mTotalStatus.DefencePower` × `mBaseDefUpScale`. The total is armour + research +
  `NAKED_DEF` (30), and the percentage defence decals scale that whole base. Logged: armour 17320 + 30 =
  17350, decals +17695, total 35045; `GetDefencePower` on a hit equals the total (× the Hater scale).
- Ordinary enemies: `NAKED_DEF` (30). Their toughness comes from VIT.

### Animals (`BrgPawn_MushBeast*`)

The catchable animals (frog, lizard, rat and the rest of `master_beast`) take the normal formula with defence
`NAKED_DEF` (30), VIT 10 (×1.4) and no resistance (`GetDeffecneAttributePower` is the base 1.0). They have
2 HP, so any hit of 2 or more kills; the game shows no damage number. `MushBeastBase.TakeDamage` adds:
fire roasts them (cooked item, no damage), stomps go through `StompDamage`, and hitting one you hold kills it
so it can no longer be caught. Logged for a frog and a lizard (both hits exact); the others are assumed the same.

### Haters and Four Horsemen

Haters (`BrgPawn_CustomCharaAI`) use the fighter path. `mBaseAtkUpScale` / `mBaseDefUpScale`
come from `master_zombie.atkup/defup` or the floor's `zmbatkup/zmbdefup` / `peatkup/pedefup`,
each as `(100 + value) / 100`. The Four Horsemen are covered in their own section, below.

**Your fighter:** `mBaseAtkUpScale` and `mBaseDefUpScale` are both **1.0**. That is the class default
(`Default__BrgCommonPawn_CustomChara`), and nothing on the player's path changes it. Only enemy fighters
(Haters, TDM defenders), the Horsemen and one scripted NPC set it.

## Native: how the fighter's totals are built

Order each time the fighter's status updates (`BrgCommonPawn_CustomChara.FinalStatusUpdate`, script):
body → mastery → equipment → decals → ailments → special → totals.

### Part level scaling (`UBrgDatabase::CalcPartParam`, `0x140fccd70`)

```
CalcPartParam(lvl, base, c) = base                        if lvl ≤ 1
                            = trunc(base × (c/100)^(lvl−1)) otherwise
```

Integer fixed-point: the running product is kept at ×10¹², and from the 7th step on each multiply is
divided back by 100 (truncating). `c` is the `_c` column as an integer percentage (1.05 → 105).
This matches the editor's durability rule `floor(dur × dur_c^(lvl−1))`, which was checked against saves.

**Partly confirmed: coefficients that aren't whole percentages.**

- The game never sees the decimal. Part data arrives as JSON master data
  (`BrgNetworkDeclStruct.GetBrgDbPartValue`, `0x140df7be0`), and `atk_c`, `def_c` and `dur_c` are read with the
  JSON object's **int** getter (`GetIntValue`, vtable `+0x288`). Whatever made that JSON had already turned
  1.055 into a whole number.
- In this masters.db, the odd ones are `atk_c` 1.055 / 1.045 / 1.164 and `def_c` 1.135 / 1.143 / 1.145 / 1.131.
  All other `atk_c` and `def_c` values are whole percentages.
- 1.164, 1.143 and 1.131 come out the same either way (116, 114, 113).
- 1.055, 1.045, 1.135 and 1.145 depend on whether the conversion truncates or rounds. One part of each, at
  level 10, full durability, before mastery and decals:

  | Part | `_c` | Base | Truncate | Round |
  |---|---|---|---|---|
  | `PT_ARM_WP001_002` (atk) | 1.055 | 405 | 628 | 684 |
  | `PT_ARM_WP016_003` (atk) | 1.045 | 1041 | 1481 | 1614 |
  | `PT_DIY_BTM_006` (def) | 1.135 | 905 | 2718 | 2943 |
  | `PT_DIY_BTM_101` (def) | 1.145 | 89 | 289 | 313 |

  One in-game reading of any of these settles it. Until then the calculator truncates.

### Weapon attack and armour defence (`GetEquipStatus`, core at `0x140fa40d0`)

Per equipped part, with `lvl` its upgrade level and `cur` its current durability:

```
maxDur   = CalcPartParam(lvl, dur, dur_c)
durRate  = clamp(cur / maxDur, 0, 1)
neo      = Hell-floor faction bonus (below), else 1
attack   = trunc((CalcPartParam(lvl, atk0, atk_c)
                  + (CalcPartParam(lvl, atk, atk_c) − CalcPartParam(lvl, atk0, atk_c)) × durRate) × neo)
defence  = same with def0 / def / def_c
```

So `atk` is the attack at full durability and `atk0` at zero, with a straight line between them.
For weapons the durability rate used is the arm's `ArmL/ArmRBreakRate`, which script sets to
`cur / maxDur` clamped to 0–1.

- **Right arm** (site 1) adds `attack` to `ArmRAttackPower`; **left arm** (site 2) to `ArmLAttackPower`.
- **Research**: for each element listed on the weapon in `master_part_atkattr`,
  Slash → + `attack × Research_Slash × 0.01`, Blunt → `Research_Blow`, Shoot → `Research_Shoot`
  The bonus uses the full `attack`, whatever the element's split percentage.
- **Armour** (sites 0 head, 3 top, 4 bottom) adds `defence` to `DefencePower`, then
  + `defence × Research_Head/Tops/Btms × 0.01`.
- **Research rounding** (`0x140fa45d7`): each bonus is not truncated on its own. It is worked out in float32,
  added to the running total (the arm's attack, or the defence of all armour so far) as a float32, and only
  then truncated: `total = trunc(f32(attack × rate) × 0.01 + total)`. So a bonus a hair under a whole number
  still counts in full: 750 × 41.6% = 311.99998, and 750 + 311.99998 is stored as 1062 (truncating the bonus
  alone gives 1061). With one save's research rates, about 0.2% of weapon levels and 0.1% of armour levels change by 1.
- **Resistances**: each armour piece's `master_part_defattr` values are summed per element.
- **Stat bonuses**: `master_part_param_offset` (`PRMOFS_HP/STM/STR/DEX/VIT/LUK`) are summed.

### Hell-floor faction bonus (`0x140fa6270`)

Player only. On the four Hell stages, a part whose faction matches the stage gets ×(constant / 1000)
on attack (weapons) or defence (armour). There are 24 constants:
`CWHELL_*` (Candle Wolf), `DODHELL_*` (D.O.D. ARMS), `MILKHELL_*` (M.I.L.K.) and `WEHELL_*` (War Ensemble),
each for normal / boss / 44CE floors and for ATKUP / DEFUP. They are all 10000 in this masters.db,
so matching gear does ×10 there.

### Equipment into totals (`ReflectionEquipStatus`, `0x140fb7120`)

```
ArmL = trunc((attack + research) × (1 + masteryL.AtkUpRate))   ; one truncation (828 of 828 logged arms)
Total.ArmLAttackPower += ArmL + ArmLAdd, then × mWeaponLAtkScale (truncated) ; same for R
Total.DefencePower    += Defence + AddDefence
stat bonus (%)         : Add.X += trunc(AddRate.X × Total.X / 100)
Total.X               += Add.X                 (X = HP, stamina, STR, DEX, VIT, LUK)
Total.DefenceAttrParamArray[e] −= armour resistance sum[e], floored at 0
```

`mWeaponL/RAtkScale` is 1, except while the Shovel is powered up (`1 + mShovelPowerUpScale`).

### Weapon mastery (`GetMasterLevelStatus`)

`AtkUpRate` = sum of `val0 × 0.01` over the weapon type's `MASTER_LVL_RWDTP_ATKUP` rows in
`master_expert_lvl_reward` with `lvl` ≤ the fighter's mastery level. Example: Machete (PTARMTP_01)
gets +5% at 2, +10% at 3, … +61% at 20.

**Rounding (native `0x140fcb870`):** the rows are added one at a time in level order, each `val0 × 0.01` in
float32, and the multiplier is `float32(1 + sum)`. The same goes for the `RAGEMOVE` rows. This can come out a hair
low: bare hands at mastery 11–12 sum to 0.59999996, so the bare body is `trunc(10 × 1.5999999)` = **15**, not 16.

### Decals into totals (`ReflectionSkillStatus`, `0x140fb7690`)

Decal attack (ArmL/ArmR/naked), defence and stat values are **added** to the totals
(defence floored at 0). Decal resistances are **subtracted** from `DefenceAttrParamArray`
(floored at 0). What each decal contributes is in **Decals**, below.

### Body stats (`GetBodyStatus`)

A plain lookup of `master_bodylvl_status_value` by level, type, grade and limit break. No arithmetic.

### Stat requirements

`lvllmt × lvllmt_c^(lvl−1)` (with decal discounts from `GetEquipLimitParamRate`) only decides whether a
part can be equipped. Being near the requirement does **not** change damage.

## Decals (`GetSkillStatus`)

Read from the script (`BrgCommonPawn_CustomChara.GetSkillStatus`) and its native helper
(`GetSkillStatus_IndependentPawnStatus`, loop at `0x140faa950`). Values are from `master_skill`.

### How it runs

- **Which decals:** the fighter's equipped decals (`UserData.GetEqSkill`); for Haters, their stored list. Any
  copied decals are added too. Each decal is a `master_skill` row: `type` plus `val0`–`val5`.
- **Two passes over the same list:**
  1. The native helper handles 172 types: flat boosts, rates, per-weapon boosts and crit.
  2. The script `switch` handles the conditional ones: faction, armour set, element, TDM, weapon + armour series.
  A few types appear in both passes (`FIREANGEL`, `ELECTROBEAST`, `WHITEFEATHER`).
- **Notation:**
  - `Vn` = `valn`, and `Pn` = `valn × 0.01`.
  - `Total` = the fighter's totals after gear, mastery and stat bonuses, but before decals.
- **Stacking:** every percentage-of-total boost is computed from that same `Total` and added. Two +15%
  attack decals give +30% of base (not 1.15²). Each add is truncated to an int on its own.
- **HP and stat adds:** `Total.X × Vn / 100` in integer maths, truncated toward zero.
- **Defaults:** every multiplier field starts at **1.0**, and decals add to it. This covers:
  - `AtkUpWeapon<type>`
  - `ArmL/RWeaponAttrUpRate`, `ArmL/RCategoryAtkUpRate`
  - `HeadShotDamageUpRate`, `SkillMoveAtkUpRate`
  - `AtkUpJustGuardCounter`, `AtkUpProvoke`, `AtkUpAfterDodge`
  - the stamina and durability rates

  Everything else starts at 0.
- **Caps (`SetSkillLimit`, `0x140fbe940`, after each decal):** four groups are capped at
  `master_skill_group.max_value`:

  | Group | Field capped | Cap |
  |---|---|---|
  | `SKLGP_H_ATKUP_DEFUP` | `FloorAtkDefUpRate` | 0.45 |
  | `SKLGP_D_ATKUP_DEFUP` | `TotalDiedCountAtkDefUpRate` | 0.42 |
  | `SKLGP_NODAMAGE` | `InvincibleRandomRate` | 30 |
  | `SKLGP_PAYBACK` | `DmgChargePer` | 0.20 |

  `master_skill_type.group` says which types belong to each group: `TOHEAVEN`; `ATKUP_DEFUP_D`; the
  no-damage-chance decals and sets; `ATK_CHARGED` and the Battle Axe set. The equip-requirement discount rates
  are also capped at 1.0.
- **Who it works for** (`meCharaType`: 0 Player, 1 Enemy):
  - Only when worn by an **enemy** fighter (a Hater or a TDM defender), never by your fighter:
    - `GUARD_HEADSHOT`, `GUARD_HEADSHOT_EX`, `PHOENIX`, `ANTI_MSR_*`
    - `ATKUP_FORTGUARD`, `HPUP_FORTGUARD`, `ATKDEFHPUP_FORTGUARD`
  - Player only: `ATKUP_DEFUP_D` and `ASSAULT_ATKUP_WOT`.
- **Set tiers:** the "ability up" decals check pieces of one armour series (`GetEquipSeriesArmorNum`). With
  1 / 2 / 3 pieces they give the `P0` / `P1` / `P2` value; the tiers replace each other, they don't add. Three
  pieces also give the extra listed for that decal.

### Into the totals (attack, defence, stats)

These change `Total.ArmL/RAttackPower`, `NakedAtkPower`, `DefencePower` or the stats, so they feed Step 1
(AttackPower, and STR/DEX in StatusRate) and Step 2 (DefencePower, VIT).

| Type | Effect | DB values |
|---|---|---|
| `ATKUP` | atk += `Total.atk × P0` (both arms and naked) | 7, 15, 30 |
| `DEFUP` | def += `Total.def × P0` | 10, 20, 40 |
| `ATKUP_DEFUP` | atk and def `+P0` | 10 |
| `HPUP_ATKUP` | HP `+V0%`, atk `+P1` | 20, 5 |
| `STRENGTHEN_BODY` | HP `+V0%`, atk `+P1`, def `+P2`, stamina `+P3`, rage-gauge rate `+P4` | 20, 15, 15, 50, 50 |
| `STRENGTHEN_BODY_B` | atk `+P0`, crit `+V1`, dodge/dash stamina `−P2`/`−P3`, no-damage chance `+V5` | 15, 10, 30, 30, 30, 10 |
| `ATK_CRIATK_MONEYUP` | atk `+P0`, crit damage `+P1`, money `+P2` | 15, 23, 30 |
| `ATKUP_CRIUP_DEFDOWN` | atk `+P0`, crit `+V1`, def `−Total.def × P2` | 40, 10, 30 |
| `DISALL_ATKUP_HPDWN` | atk `+P0`, equip requirements become `V1%`, HP `−V2%` | 40, 80, 30 |
| `WWEP_ATKUP` | atk `+P0` if both hands hold the same weapon type and it isn't two-handed | 10, 20 |
| `WWEP_ATKUP_EX` | as `WWEP_ATKUP`, plus dodge stamina `−P1` | 30, 50 |
| `FIGHTER_STATUP` | HP, stamina, STR, DEX, VIT, LUK each `+V0%` | 10, 20 |
| `STATUP_K7` | all stats `+V0%` | 7 |
| `DMGUPLIFELOW_STATUP` | all stats `+V2%`, plus the hit bonus of `DMGUP_ELIFELOW` | 30, 70, 8 |
| `STATUP_FASTEAT_HPCUREUP` | all stats `+V2%`, eat speed, recovery | 80, 55, 5 |
| `ARRANGE_STATUP_<faction>` | 3+ armour pieces of that faction: def `+P0` | 20 (8) |
| `ARRANGE_STATUP_ALL` | 3+ pieces of any one faction: faction rate `+P0`, def `+P1`, crit `+V2` | 20, 20, 20 |
| `PECKER_ABILITY_UP` | Pecker + D.O.D. ARMS series 019: atk `+P0/P1/P2`, def `+P3/P4/P5` | |
| Weapon "ability up" sets | def boosts for Spear, Thunder Rod, Flame Radiation, Morning Star, Fireworks, Square Timber, Hammer (3 pc) | |
| `ATKUP_FORTGUARD`, `ATKDEFHPUP_FORTGUARD`, `ATKUP_GAUGEUP_FORT`, `ASSAULT_ATKUP_WOT` | atk (and def/HP) `+P0…`, only during a TDM battle. The `FORTGUARD` ones work only for enemy fighters (defenders) | |

Applied after the loop, from conditions at the time:

| Type | Condition | Effect | DB values |
|---|---|---|---|
| `ATKDEFUP_HPMAX`, `NATURALHEAL_ATKDEFUPHPMAX` | HP is full | atk and def `+P0` (`+P1` for the second) | 15, 30 |
| `ATKDEFUP_HPLOW` | `(HP−1)/(HPmax−1) ≤ P1` | atk and def `+P0` | 30/60 at ≤15% |
| `TOHEAVEN` | always | atk and def `+ V0 × 0.001 × n`, max 45%. `n` is the current floor (confirmed in game): +0.2% per floor, capped at floor 225 | 2 |
| `ATKUP_DEFUP_D` | player only | atk and def `+ V0 × 0.001 × total deaths`, max 42% | 1 |
| `ATKUP_NODMG` | per kill without taking damage | atk `+P0` per kill, up to `P1` | 10, 100 |

### Faction and element rates (per hit, `GetWeaponSkillAtkUpRate`)

For a melee hit with arm X (or a projectile, which captures the same two rates when fired):

```
WeaponRate = AtkUpWeapon[weapon type] × ArmXWeaponAttrUpRate × ArmXCategoryAtkUpRate
```

This is one factor of **AdjustRate** in Step 1.

**Fireworks (`PTARMTP_44`):** it isn't in the function's per-hand weapon list, so a hit with the hand gets no
`AtkUpWeapon` rate. Its rate is applied on the projectile path instead: when the hit is a `BrgProjectile_Fireworks`
(shot) or `BrgProjectile_FireworksSp` (rage shot), the rate is × `AtkUpWeaponFireworks`, which `FIREWKS_ATK_UP`
(Fireworks Addict, +30%) raises in the native decal helper. The bash gets no Fireworks rate, and the M2G-87's fireworks
round (`BrgProjectile_RedNapalmFireworks`) is skipped.

**Faction (`ArmXCategoryAtkUpRate`, starts at 1.0):**

| Type | Effect | DB values |
|---|---|---|
| `DIY_UP`, `MIL_UP`, `FAN_UP`, `SPO_UP` | `+P0` on an arm whose weapon is that faction. Defence `+P0 ×` the defence of that faction's armour pieces | 7, 24 (NMH 10) |
| `ARRANGE_STATUP_ALL`, `SUPER_DEFUP_NMH`, `SUPER_DEFUP_QOH` | `+P0` on both arms with 3+ pieces of one faction. They also add crit, stamina and no-damage chance | 20; 10/30; 20 |

**Element (`ArmXWeaponAttrUpRate`, starts at 1.0):** `+ split%[e] / 100 × P` for each listed element `e`,
using that arm's weapon element split. Example: a 100% Slash weapon with `ATKDEFUP_SLASH` 10 hits ×1.10. A 50/50
Slash/Fire weapon gets ×1.05.

| Type | Element bonus | Extra | DB values |
|---|---|---|---|
| `ATKDEFUP_SLASH` / `_STRIKE` / `_FIRE` / `_ELECTRIC` / `_POISON` | that element `P0` | | 10 |
| `ATKUP_SLASHSTRIKE` | Slash `P0`, Blunt `P1` | | 10, 10; 40, 40 |
| `WARRIORS` | Slash and Blunt `P0` | Shoot resist `+V1` | 30, 20 |
| `GUNMAN` | Shoot `P0` | reload ×`(1+P1)` | 15, 100 |
| `FEMALE_GUNMAN` | Shoot `P0` | armour-piercing shot | 15, 100, 500 |
| `WHITEFEATHER` | Shoot `P0` | headshot `+P1`, less spread | 15, 70, 30, 15, 50 |
| `FIREANGEL` / `ELECTROBEAST` | Fire / Electric `P1` | burn / shock time `−P0` (1000 = immune), resist `+V2` | 1000, 30, 20 |
| `POISONMASTER` | Poison `P0` | poison recovery | 10 |
| `POISONGENERAL` | Poison `P0` | poison resist `+V1` | 30, 20 |
| `E_BURST` | on a Slash/Blunt weapon, the first of Fire, Electric, Poison it has: `P0` | that arm's crit damage `+P1` | 50, 15 |

**Per weapon type (`AtkUpWeapon<type>`, starts at 1.0):**

- `<WEAPON>_ATK_UP`: `+P0`. Every weapon type has one, Machete 30.
- `<WEAPON>_UP_K7` / `_UP_NMH`: also `+P0`.
- Weapon "ability up" sets (weapon equipped plus 1–3 pieces of the matching armour series) also give
  `+P0/P1/P2` for these weapons: Shovel, Hammer, Iron, Bike, Cleaver, Nail Bat, Shotgun, Chainsaw, Arc Welder,
  Fire Baton, Drill, Boxing Glove, Shishimai, Taser.
- Assault Rifle: an extra ×`AtkUpWeaponAssaultRifleHpMax` at full HP, from the MIL 001 set.

**Resistances:** `RESISTUP_<element>` adds `V0` (DB: 20). This and every other resist add lowers the
damage-taken % for that element (see `ReflectionSkillStatus`).

### Critical

- Chance: + `CriticalUpPer`, in percentage points.
  - `CRIUP` `+V0` (10, 20, 30)
  - `CRIUP_ATKUP`, `CRIUP_ATKUP_K7` `+V0` (20, 15)
  - `CRIUP_DECDUR_DOWN` `+V0` (15)
  - `STRENGTHEN_BODY_B`, `ATKUP_CRIUP_DEFDOWN`, `ARRANGE_STATUP_ALL`, `SUPER_DEFUP_NMH`
  - Katana set
  - Yoyo, Crossbow and Sabre sets add only while in that weapon's attack or skill-move state.
- Damage: crit multiplier = `1.5 + CriticalAtkUpPer` (+ `CriticalAtkUpPerL/R` for the arm used).
  - `CRI_ATKUP` `+P0` (45 → ×1.95)
  - `CRIUP_ATKUP` `+P1` (45; K7: 22)
  - `ATK_CRIATK_MONEYUP` `+P1` (23)
  - `E_BURST` `+P1` on that arm
  - Katana, Yoyo and Shishimai sets (3 pc)

### Multipliers on Step 1's AdjustRate (`GetAttackPowerAdjustRate`)

| Type | Effect | DB values |
|---|---|---|
| `ATKUP_ANTI_HIGHLV` | ×`(1 + P1)` if target level − own level ≥ `V0` | 5, 30 |
| `ATKUPSURROUNDENEMY` | `n = clamp(enemies targeting you − V1 + 1, 0, V2 − V1 + 1)`, ×`(1 + P0 × n)` | 10, 1, 5 → up to ×1.5 |
| `JUST_GUARD_ATK_UP` (also Spear set, `SPDUP_DODGEUP_NMH`) | next hit after a just guard ×`(1 + P0)` | 50 |
| `FINAL_BLOW` | next hit after a provoke ×`(1 + P0)` | 20 |
| `BEAM_MACHETE_UP_NMH` | Machete `+P0`; next Machete hit after a provoke ×`(1 + P1)` | 20, 30 |
| Knife / Revolver sets (3 pc) | next Knife / Revolver hit after a dodge ×`(1 + P3)` / `(1 + P5)` | |

The one-shot buffs are used up by the hit. `OutRangeAttackUpArray` is supported but no decal in the DB uses it.

### Added on the hit (`CauserDamageRevision`, Step 2 item 6)

Each adds `Damage × rate`, all computed from the same damage, so they add rather than multiply.

| Type | When | Rate | DB values |
|---|---|---|---|
| `LESDMG_STEALTH` | stealth backstab (`BackAtkState`) | `P0` | 50, 100, 20 |
| `LESDMGFALL_ATKUPSTEALTH` | backstab, and no fall damage | `P0` | 30 |
| `DISCOUNT_ALL_NMH` | backstab | `P1` | 90, 50 |
| `WDMG_DOWN` | stomp (`StompAtkState`) | `P0` | 100, 50, 10 |
| `WEP_SPDUP` | two-handed grip, not bare hands | `P0` | 20 |
| `DMGUP_ELIFELOW`, `DMGUPLIFELOW_STATUP` | target health ≥ `P1` | `P0` | 20 at ≥70% |
| `ATK_CHARGED`, Battle Axe set | stored payback damage is added to the next hit (see **Payback**, below) | — | 20 |
| Bat set (3 pc) | 3rd hit of the Nail Bat combo, `V3`% chance | 1.0 (home run) | |
| Bowling set (3 pc) | bowling combo hit ≥ 3, `V3`% chance | `P4` | |
| Pitching Machine set (3 pc) | baseball, `V3`% chance | `P4` | |
| Revolver / Rocket Launcher sets, `ZERO_POSITION_SHOT_WOT` | close-range shot | `rate × (Range − max(0, dist − Min)) / Range`: full at ≤ `Min`, 0 at `Max` | |

`DMGUP_ELIFEHIGH` uses the same code and fields as `ELIFELOW`, so both check health **≥** the threshold.
The `TargetHpHigh…`, `DifferGender…` and `ComboFirst/Second…` bonuses exist in the code, but no current decal uses them.

### Headshot, skill moves, damage taken

- **Headshot rate R** (Step 2 item 4), fixed when the projectile is fired (`InitializeActivate` →
  `BrgPawn_CustomCharaPlayer.GetHeadShotRate`):
  - R = (`ANI_CH_ATK_Shot_HeadShot` scale / 100 = 4.0) × weapon `master_part.hsscl` / 100 × `HeadShotDamageUpRate`.
  - `HeadShotDamageUpRate`: `HEADSHOTUP` `+P0` (70), `WHITEFEATHER` `+P1`, Sniper set.
  - hsscl by weapon: Archery 700 (R = 28), M2G-87 100, Sniper Rifle 65, Assault Rifle 40, Revolver 35,
    Rocket Launcher 30. Every other weapon is 0.
  - M2G-87 bullets scale R again by `REDNAPALM_BULLET_HEADSHOT_*` / 100 (`BrgProjectile_RedNapalm*.GetHeadShotRate`):
    shot 1 rifle 33, shot 2 shotgun 0, shot 3 knife 40, shot 4 grenade 0, shot 5 fireworks 34, shot 6 rocket 0.
    With a ×1.7 headshot decal: rifle 4 × 1.0 × 1.7 × 0.33 = ×2.244, knife ×2.72 (both seen in game).
  - If R < 1 it becomes 1, so a 0-rated weapon's shot to the head is ×1.
  - Melee hits (not a projectile) get R = 1. The shooter must be able to headshot (`IsCanAttackHeadShot`):
    a player in a shot state with the aiming camera, or a drop kick, the Sniper Rifle rage move or an Archery attack.
  - An enemy fighter wearing `GUARD_HEADSHOT` (80) / `_EX` (100) turns R into `R − (R − 1) × P0`.
  - No bonus while the target's animation disables headshots, on keep-damage hits, or on a fighter with
    `bHeadShotDisable`.
- **Skill moves:** × `SkillMoveAtkUpRate` (`RAGE_SPDUP_ATKUP_K7` `+P1`: 20, 30). Sword, Ice Hockey, Bike, Beam
  Machete and Shotgun sets add skill-move boosts for their weapon.
- **Damage taken (defender's `DamageRevision`):**
  - `PHOENIX` (enemy fighters only): fire-element hits × `(1 − P2)`, Fire Rod hits × `(1 − P3)`. DB: 20, 100, 20, 60.
  - `DOWNDAMAGE_DOWN`: `DownDamageRate = 1 − P0` (80 → 0.2). The game uses the lower of this and 0.65.
  - `SANDBAG`: guard damage `−P0`.
  - `DEATH_PROOF`, `DEFUP_DEATH_PROOF`: survive a lethal hit at 1 HP.

### Payback (`ATK_CHARGED`, Battle Axe set)

- **Building the pool** (`PostTakeDamageCallback`): every hit you take adds to a stored pool:
  ```
  pool += final damage taken × DmgChargePer
  pool  = min(pool, MAX_ACCUMLATED_DMG_LIMIT)   (master_const_int: 15000)
  ```
  - `DmgChargePer` is the sum of `ATK_CHARGED` `P0` (20) and the Battle Axe set (`P0/P1/P2` = 5 / 10 / 20 for 1–3 pieces).
  - The sum is capped at 20% by `SKLGP_PAYBACK`.
- **Spending it** (`CauserDamageRevision`): your next hit that lands adds the whole pool to its damage, then the
  pool goes back to 0. The pool is added at Step 2 item 6, so it still gets the ×0.9, the target's resistance and
  the Horsemen's own rates afterwards.
- **Reset:** the pool is also cleared when your body status resets (a new fighter or a revive).
- **Battle Axe lifesteal** (3 pieces, `P3` = 20%): Battle Axe hits and Battle Axe gore finishes heal
  `damage dealt × DrainRateBattleAxe`, at least 1. Per hit, healing is capped at `HP max × DrainRateMax`, and the
  set raises `DrainRateMax` to at least `P4` (7%). This is healing only; it doesn't change damage.

## Rage moves (skill moves)

Confirmed (script `BrgCommonPawn_CustomChara.GetAttackPower` and helpers; mastery from native `0x140fcb870`).

A rage-move hit goes through the normal Step 1 and Step 2. Two things are different:

- **MotionRate** comes from the move's own `master_atk_scale` rows (`…_Special…`). These are usually much
  higher: the Machete's `ANI_CH_ATK_WP01_Special_Out` is 293, against 100–160 for its combo hits.
- **AttackPower** gets one more factor:

```
AttackPower = arm attack × mBaseAtkUpScale × ChargeRate × WeaponPowerUpRate × RageRate
RageRate    = Mastery × DecalAll × DecalWeapon × MoveRate × Tension
```

| Factor | Source | Value |
|---|---|---|
| **Mastery** (`mMstLvlArmX.SkillMoveAtkUpRate`) | `1 + Σ val0 / 100` over that weapon type's `MASTER_LVL_RWDTP_RAGEMOVE` rows in `master_expert_lvl_reward` with `lvl` ≤ mastery level. The rows add; they don't replace each other | see below |
| **DecalAll** (`mSkillStatus.SkillMoveAtkUpRate`) | 1.0 + rage decals, e.g. `RAGE_SPDUP_ATKUP_K7` `+P1` (see **Decals**) | 1.0 with none |
| **DecalWeapon** (`GetSkillMoveSkillAtkRate`) | weapon-set decals, by move ID: Sword (`SKL_29_*`), Ice Hockey (`SKL_35_0`), Bike (`SKL_31_0`), Shotgun (`SKL_15_0`), Beam Machete (`SKL_01_*`) | 1.0 for other moves |
| **MoveRate** (`GetArmSkillMoveAtkRate`) | `master_sklmv.atk_rate / 1000` for the move the weapon has (`master_part.sklmv`) | 1.0 for 221 of 233 moves |
| **Tension** (`GetAttackPowerUpRateSkillMoveByTension`) | a stub in this build | always 1.0 |

- **Which arm:** the arm doing the move gives the arm attack, the mastery and the move. If the move being used isn't
  the one on either arm, MoveRate is 0. That can't happen in normal play.
- **Rage gauge:** the gauge level doesn't change damage. Tension is the only factor that could, and it always
  returns 1.0. `gauge_cost` (1–3 bars) only decides whether the move can start.
- **Also counted as rage moves:** the Beam Yo-Yo special (`ANI_WP_ATK_WP52_Special`, move `SKL_47_0`) while its
  timer runs, and `ANI_CH_ATK_WP28_Special` (Pitching Machine).
- **Shovel:** its rage move is a timed power-up, not a hit. While it's on, normal Shovel attacks get × Mastery
  × DecalAll × DecalWeapon × MoveRate (through `GetWeaponPowerUpAttackRate`), and also × `mWeaponXAtkScale`
  (`1 + mShovelPowerUpScale`).
- **Four Horsemen:** their rage moves are also × `RAGEATKUPRATE / 100`. Black Thunder does this in its own
  `GetAttackPower`.

**Mastery rage bonus** (cumulative):

| Weapon type | Rows (level: +%) | Rate at those levels |
|---|---|---|
| 53 weapon types | 4: +10, 11: +15, 18: +20 | ×1.10, ×1.25, ×1.45 |
| Bare hands (`PTARMTP_00`) | 3: +10, 10: +15, 14: +20 | ×1.10, ×1.25, ×1.45 |
| Shovel (`PTARMTP_38`) | 4: +2, 11: +4, 18: +6 | ×1.02, ×1.06, ×1.12 |

**Moves whose `atk_rate` isn't 1000:**

| Move | `atk_rate` | Rate | Weapons |
|---|---|---|---|
| `SKL_01_0R` | 5000 | ×5.0 | Jungle Machete E RG |
| `SKL_01_0R_H` | 2000 | ×2.0 | Fenrir |
| `SKL_10_0R` | 5400 | ×5.4 | Iron Hammer RG |
| `SKL_10_0R_H` | 3000 | ×3.0 | Lunatic |
| `SKL_10_0ER` | 100000 | ×100 | Iron Hammer EXRG |
| `SKL_12_0` | 1500 | ×1.5 | Masamune Blade (all), Masamune Blade TDM |
| `SKL_11_3` | 1350 | ×1.35 | Spirit Lance S and up (`WP013_004/005/0H4`) |
| `SKL_29_1` | 1300 | ×1.3 | Asgard |
| `SKL_25_1` | 1100 | ×1.1 | Mad Police |
| `SKL_40_1` | 800 | ×0.8 | Midnight Empress |
| `SKL_04_3` | 600 | ×0.6 | Assassin's Crossbow S and up (`WP004_004/005/0H4`) |
| `SKL_31_0` | 600 | ×0.6 | Motor Psycho (all Bike variants) |

**Example:** Machete at mastery 18, no rage decals, normal move: RageRate = 1.45 × 1 × 1 × 1.0 × 1 = ×1.45, on top
of the move's MotionRate (2.93).

### Charge and weapon power-up (`GetChargeAttackRate`, `GetWeaponPowerUpAttackRate`)

Both are 1.0 for most attacks. They apply to normal attacks as well as rage moves.

- **Charge:** `c = charge time / max charge time` (0–1). Constants are `master_const_int` ÷ 1000.

  | Weapon | Formula | Constant | Range |
  |---|---|---|---|
  | Archery (not a direct shot) | `0.15 + c × 0.85` | `ARCHERY_DAMAGE_RATE_MIN` 150 | ×0.15 – ×1.0 |
  | Bike | `0.35 + c × 0.65` | `MOTO_DAMAGE_RATE_MIN` 350 | ×0.35 – ×1.0 |
  | Morning Star | `1 + c × 0.65` | `FLAIL_OVERDRIVE_RATE` 650 | ×1.0 – ×1.65 |
  | Pecker strong attack | `1 + c × 3.0` | `PICKAXE_R_OVERDRIVE_RATE` 3000 | ×1.0 – ×4.0 |
  | Shovel | `1 + c × 2.1` | `SHOVEL_OVERDRIVE_N_RATE` 2100 | ×1.0 – ×3.1 |
  | Stun Rod, everything else | 1.0 | | |

- **Power-up:**
  - Fire Baton flame level 1: ×1.4 (`FIREBATON_POWER_UP_RATE` 1400). Level 2: ×0.6 (`FIREBATON_POWER_DOWN_RATE` 600).
  - Sabre combo hit `n` ≥ 2: `+ 0.1 × (n − 2)` (`SABER_JUSTCOMBO_ATK_UP_RATE` 100).
  - Shovel power-up: see above. The weapon scale is `1 + SHOVEL_OVERDRIVE_RATE / 1000` = ×1.04.
  - Taser direct shot with a liberated weapon, while shocking: ×2.0 (class default).
  - Pale Wind Bobsled with a liberated weapon: ×1.3 (class default).

## Status ailments (mushrooms)

Confirmed. Eating a mushroom runs `BrgPawn_Base.EatMushroom` (script). Effects that last a while become numbered
ailments (`EBrgStatusAilment`). Native `GetStatusAilmentStatus` (`0x140fb1080`) turns the active ailments into
numbers, and `ReflectionStatusAilmentStatus` (`0x140fb7910`) adds them to the totals. This runs after decals, so
"% of total" here includes decal boosts. Only fighters have this.

`V` is the effect's `val0` (or `val1` where noted) from `master_mushroom_efc`.

| Mushroom effect | Ailment | What it does | DB values (`val0`, `val1`) |
|---|---|---|---|
| `MSREFCTP_ATK_UP` "Attack Up" | Attack (2) | ArmL, ArmR and naked attack `+= trunc(Total × V / 100)` | 50 (30 s or 40 s) |
| `MSREFCTP_DEF_UP` "Damage Down" | DamageDown (50) | `DamageDownRate += V / 100` | 50 (30 s or 40 s) |
| `MSREFCTP_RISK` "Attack Up / Damage Up" | RiskAttack (51) + RiskDamageUp (53) | attack `+= trunc(Total × val0 / 100)`; `DamageDownRate −= val1 / 100` | 100/50, 120/60, 200/80 |
| `MSREFCTP_RISK2` | NewRiskAttack (52) + NewRiskDamageUp (54) | the same, in separate fields | 75/25 (25 s, 35 s) |
| `MSREFCTP_MULTIPLY_ATK` "Next attack only" | — | sets the trump card: next hit × `(100 + V) / 100` (Step 1) | 100, 150, 300 |

- **Damage taken:** `Total.DamageDownRate` starts at 1.0 and is multiplied by the ailment sum, which starts at 0.
  So with no effect active the rate is 0, and Step 2 multiplies by 1.
  - Damage Down 50 → ×0.5.
  - Risk 01 → ×1.5.
  - Damage Down 50 and Risk 01 together → ×1.0.
- **Attack:** the Attack and Risk bonuses go into `Total.ArmL/ArmRAttackPower` like any other attack.
- **Targets that cancel Risk:** an enemy fighter with `bInvalidMushRisk` (from an `ANTI_MSR_*` decal) cancels the
  Risk part of your attack with × `(1 − RiskAttack / arm attack)` (`CauserDamageRevision`).
- **Jackals:** Jackals (Awakening, Reborn) cancel the New Risk part and the trump card in the same way.
- **Others, for completeness:**
  - Defence ailment (3): def `+= Total.def × V / 100`. No mushroom uses it in this DB.
  - HpMaxUp (27), Stamina (4).
  - FireResistUp (34), ElectResistUp (35), PoisonResistUp (36): add `V` straight to resistance.
  - EmptyHandsAtkUp (33): only for an empty hand.

## Moves (animation notifies)

Confirmed. Melee hits come from attack notifies placed on the animations (`BrgAnimNotify_Attack*`, in
`AS_CH_Main_*_SF.upk`). Each notify carries a `BrgAttackInfo`:
- `DbAttackID`: the `master_atk_scale` row that gives MotionRate and the STR/DEX rates
- `DamageType`, `KnockBackPower`
- `eAttackHitType`, `EveryHitClearIntervalTime`
- `TakeKeepDamageMax`: the burn tick count

[attack-moves.json](attack-moves.json) lists all 212 player attack IDs found in these packages. For each one it
gives its animations, hit type, hit windows per animation, interval, damage type, burn ticks and `master_atk_scale`
values.

- **Defaults** (`Default__BrgAnimNotify_AttackBase`):
  - Hit type `Once`, interval 0.1 s, damage type Weak, burn ticks 0.
  - Throws default to the Special damage type.
- **Hits per move:**
  - **`Once`:** each notify window hits each target once. The hit list is cleared when a window opens and when
    it closes. 203 moves have one window, and 9 have two to five.
  - **`Every`:** while the window is open, the hit list is cleared every `EveryHitClearIntervalTime`, so the
    same target is hit again each interval. Moves that use it:

    | Weapon | Interval |
    |---|---|
    | Lion Knuckles (WP062) combos | 0.05 s |
    | Pitching Machine (WP028) | 0.075 s |
    | Buzzsaw Knuckles (WP006) | 0.1 s; its first heavy (`_B`) combo: 0.04 s |
    | Yo-Yo and Jackal Yo-Yo (WP033 / WP052) loops | 0.1 s |
    | Jackal Yo-Yo special loop | 0.2 s |
    | Drill Arm (WP036) | 0.15 s, then 0.2 s |
    | Fireball Baton combo 4 | 0.2 s |
    | Vajra of Light (WP057) heavy | 0.345 s |
    | Steel Axe (WP003) special, Static Massager (WP055) ray, Bobslayer (WP059) special | 0.5 s |

    These are the moves where `master_atk_scale.scale` is small (Lion Knuckles combos: 9).
  - **`PawnOnce` / `StateOnce` / `LoopOnce`:** a target is hit only once across the whole move or state. Used by
    the Yo-Yo specials, Striker Flail (WP024) and Timber Rebellion (WP064).
- **Missing rows:** 5 attack IDs have no `master_atk_scale` row, so they use scale 1.0 and STR/DEX 0.5/0.5:
  - `ANI_CH_ATK_JumpAttack_02`
  - `ANI_CH_ATK_WP05_Special`
  - `ANI_CH_ATK_WP06_Special_Out`
  - `ANI_CH_ATK_WP06_Special_Out_02`
  - `ANI_CH_ATK_WP47_Special_Out_02`
- **Notifies with no attack ID:** these are mostly gun fire (`AttackFire`), throws and finishers. Gun damage uses
  the projectile's own attack ID instead.
- **WP numbers:** these are animation families (the `PT_ARM_WPnnn_*` model number), not `PTARMTP` weapon types.

## Guard

Confirmed. A hit is blocked if `IsCanGuard` passes after Step 2 has worked out the damage
(`BrgPawn_Base.TakeDamage`). The guard breaks instead if stamina is 0 or less, the hit is a guard-break
type, or a just guard failed. `IsGuardThroughDamage` hits (Morning Star swings, for example) go through as
the Weak damage type.

Fighters run `BrgCommonPawn_CustomChara.AdjustGuardDamage`. Other pawns take 0 from any blocked hit.

```
if a GuardInvin ailment is active: Damage = 0
Base   = 1.0  (GUARD_DMG_REDUCE_PER 1000: melee hits, and Medusa's projectiles)
       | 0.15 (GUARD_SHOTDMG_REDUCE_PER 150: other projectiles)
       | 0.5  (GUARD_SHOTDMG_JAC2_REDUCE_PER 500: Jackal Reborn's homing missiles)
if just guard: Base × 0.5 (JSTGUARD_DMG_REDUCE_PER 500)
Weapon = grdscl / 100 of the guarding arm(s):
           two-handed grip: that arm's grdscl
           otherwise: (grdscl R + grdscl L) / 2
           Morning Star's own guard: FLAIL_GUARD_DAMAGE_REDUCE_RATE 80 → 0.8
Fire   = Phoenix decal's FireGuardRate on a fire-element hit, else 1
Blocked damage = int(Damage × Base × Weapon × GuardDamageRate × Fire)
```

- **Melee:** a guarded melee hit only shrinks by the weapon's `grdscl`. Weapon `grdscl` values in the DB
  range from 22 to 100. Most are 35, 44, 53, 62 or 71.
- **Just guard:** sets the hit to 0 and flips the attacker. `AdjustGuardDamage` still runs with the just-guard
  rate, but on 0.
- **`GuardDamageRate`:** no script ever changes it, so it stays 1.0.
- **Phoenix (`SKLTP_PHOENIX`, enemy fighters only):** lets them guard fire hits, with
  `FireGuardRate = 1 − val0 / 100` (DB 20 → 0.8).
- **Stamina cost of a block** (`GetGuardStaminaConsumption`):
  `Damage / MaxHP × MaxStamina × GuardStaminaRate (decal) × guard rate × just-guard rate`
  (× the shield rate while shield-guarding). `Damage` here is the damage before the guard reduction.

## Guns and other projectiles

Confirmed.

- **At firing** (`BrgProjectile_Base.InitializeActivate`) the projectile copies the shooter's
  `GetAttackPower(attack ID)`. That includes weapon attack, charge rate, power-up rate and rage rate.
  - It also copies the arm's weapon-element and category decal rates. Its element split is the attack ID's own row
    in `master_atk_scale_atkattr` if there is one, otherwise the weapon's (see Step 2, item 10).
  - It multiplies by `GetFloorAtkRate`, which is 1.0 for fighters. Grenades and fireworks thrown by other
    enemies use the floor's `gmcdmgscale / 100` instead.
- **On a hit** the projectile calls the shooter's `TakeAttack` with that copied power. Step 1 then runs
  normally, except that `AttackPower` is the copied value (`GetDirectAttackPower`).
  - StatusRate (STR/DEX), the motion rate, the random roll and crits all apply, using the
    shooter's stats at the moment of the hit.
  - AdjustRate applies too. The out-of-range shooting decals measure from the firing point.
- **No distance falloff:** shotguns only change knockback and damage type with distance:
  - under 1.25 m: Strong
  - under 2.5 m: Strong, with less knockback
  - beyond that: Weak
  Damage is the same. Red Napalm's shotgun does the same with its own ranges.
- **Shotgun pellets** (`BrgWeapon_Shotgun.FireDiffusion`): 8 per normal shot, 16 for the rage shot.
  - The first normal pellet flies straight. The rest spread up to 25°.
  - Each pellet is its own hit with the full copied power, so one target can take several.
  - An armour-piercing shot makes only the first pellet armour-piercing.
- **Last round:** when the magazine and the spare ammo are both empty, the last shot is multiplied by:
  - Sniper Rifle: × `SniperRifleLastShotAtkUpRate`. The Sniper set (`SKLTP_SNIPER_RIFLE_ABILITY_UP`), 3 pieces:
    +val3/100 = +0.5, so ×1.5.
  - Rocket Launcher: × `RocketLauncherLastShotAtkUpRate`. The Rocket set, 3 pieces: +val5/100 = +1.0, so ×2.0.
- **Armour-piercing shots** (`FEMALE_GUNMAN`):
  - The bullet doesn't make a normal hit. It bursts and hits every pawn within `mArmorPiercingExplodeRadius`.
  - The power is × `ArmorPiercingShotAtkUpRate` (`+val1/100`, DB 100, so ×2.0). It multiplies the
    projectile's copied attack power (the arm total) before Step 1: logged 13755 → 27510.
  - It needs a War Ensemble gun in either hand (`IsEquipMilitaryGun`: any `BrgWeapon_GunBase` from a War Ensemble part,
    and the M2G-87 is one) held for `ArmorPiercingShotTime` seconds. The burst's hit has no bone, so no headshot.
  - The calculator offers it as **Armour-piercing shot** when the fighter has the decal and the hit is a shot.
- **M2G-87 (WP056):** each mode fires its own bullet class, with its own elements and headshot scale.
  - An M2G-87 whose element split has fire, electric or poison (the FireFly, `0H1` / `0H5`) fires the `_FF_` copies
    of shots 1-3 (`BrgProjectile_RedNapalm*.InitializeSpawn`): same scale, own elements (rifle and shotgun fire 10 /
    shot 90, knife fire 20 / slash 80, against shot 100, shot 100, slash 100 on the plain M2G-87).
  - Its rage move (`ANI_CH_ATK_WP56_Special`, fire 30 / shot 70) is not a projectile, so it never headshots.
- **Guarding** a projectile uses the 0.15 base rate (see **Guard**).

## Burn, shock and poison

Confirmed. Damage over time is a list of `KeepDamage` entries on the target. Each entry repeats a fixed
damage every `IntervalTime` seconds, `TakeMax` times. Each tick goes through `TakeDamage` as a new hit,
so Step 2 runs on it:
- defence
- × 0.9
- the target's resistance to that element (the tick is 100% that element)

None of these damage types is fixed or ignores defence. A tick can't crit, because Step 1 doesn't run.

### Burn

- **Start:** a hit whose element split includes fire (or a Fire damage type) starts a burn if
  `KeepDamageMax > 0` and the fire part × fire resistance is at least 1 (`IsTakeKeepDamage`).
- **Tick damage** (`TakeKeepAttack`):
  `int(Atk × 0.07 × FireKeepDamageUpRate)`, at least 1.
  - `Atk` is the hit's Step 1 attack power, before defence, with its random roll and crit (a crit burns harder;
    every logged tick was exactly 7% of the hit that set it).
  - 0.07 is `FIRE_WEP DOT_PER` 70 / 1000.
  - `FireKeepDamageUpRate` comes from decals: `FireDmgUpRateFlameRadiation` for the Flamethrower and
    fireballs, and `FireDmgUpRateFireBaton` for the Fire Baton and its projectiles. Otherwise it is 1.
- **Ticks:** once a second.
  - Projectiles: `FIRE_WEP_DOT_TIME_S` 80 / 10 = 8 ticks, or `_L` 160 / 10 = 16 for the long ones.
  - Melee: set per move in the animation's attack notify (`TakeKeepDamageMax`, default 0).
    - It is 8 on the Machete (WP001), Longsword (WP019), Fireball Baton (WP040), Motor Psycho (WP041) and
      Hockey Stick (WP043) move sets. Every other melee move has 0, so it never starts a burn, even with fire
      in its element split.
    - A burning Square Timber is fixed at 8.
  - The target's `FireDmgTimeReductionRate` decal cuts the tick count by that share.
- **Re-burning:** a new burn on a target that is already burning replaces the damage and count. It does not
  stack.
- **Phoenix (enemy fighters):** they heal instead of burning:
  `(tick − tick × Def / (500 + Def)) × fire resistance × FireRecoveryRate`.
- **Floor fire:** standing in fire uses `FIRE_DOT_PER` 26 (0.026) and `FIRE_DOT_TIME` 120 / 10 = 12 ticks.

### Shock

A weapon hit with an electric element doesn't add damage over time. `TakeKeepAttack` turns it into
`ElectricMinimum`, which `TakeKeepDamage` turns down. The shock is a stun, plus the electric part of the hit
itself. Only things that pass the `Electric` damage type straight to `TakeKeepDamage` (hazards) tick.

### Poison

```
part    = poison-element part of the hit's final damage (after poison resistance)
Accum  += part × 0.5 × poison resistance              (POSONING_DEF_RATE 500)
if Accum ≥ 60 (POSONING_LIM):
    Accum = 0
    PoisonDamage = poison resistance × part × 0.2     (POSONING_DMG_RATE 200)
    (if you poisoned yourself: at most MaxHP / 100)
```

- **Ticks:** one per second (`POSONING_DMG_INTERVAL` 30 / 30). It lasts `30 + Rand(40)` seconds, so 30 to 69 ticks
  (`POSONING_TIME_MIN/MAX`).
- **Already poisoned:** build-up stops. If poisoned again, the stronger damage and the time left carry over.
- **Strength:** `PoisonDamage ≥ 20` (`POSONING_MOUDOKU`) is Deadly Poison (`MSREFC_POISON_02`). Below that it
  is `MSREFC_POISON_01`.
- **Resistance counts several times:** once in the hit's part, once in the build-up, once in
  `PoisonDamage`, and again on each tick through Step 2.
- **Who can't be poisoned:** Tubers and other ordinary enemies (`BrgPawn_NormalEnemyBase`) never take poison
  damage over time.
- **Build-up fades:** `POSONING_DECAY` 4 goes into `mPoisonAccumRecovery`. Script never uses it, so the fade
  happens in native code. It is probably 4 per second.

## Stagger and fall damage

Confirmed.

- **Stagger meter** (`TakeAccumuDamage`): every hit that lands adds
  `damage × attacker rate × 1.5 if the target was hit mid-attack (COUNTER_ACCUMU_DMG_RATE 1500)` to the
  target's `mAccumuDamage`.
  - The attacker rate is the weapon's `grgscl / 100` for fighters, or 1.0 for others. Projectiles copy it when fired.
  - The target staggers once the meter reaches `0.5 (ACCUMU_DMG_LIMIT_PER 500) × LimitAdjust × MaxHP`.
  - It drains by `0.08 (ACCUMU_DMG_RECOV_PER 80) × MaxHP` per second.
  - After a counter hit, the target counts as "counter-hit" for `COUNTER_DAMAGE_TIME` 150 / 30 = 5 s.
- **Fall damage** (`TakeFallDamage`):
  `int(body HP × (0.15 + 0.05 × max(0, height − 6 m) in metres))`
  - 0.15 is `FALL_DMG_BASE` 150, 0.05 is `FALL_DMG_INC` 50, and 6 m is `mFallDamageStartHeight` 600.
  - "Body HP" is `mBodyStatus.Hp`, the HP from level and stats before gear.
  - The Fall damage type ignores defence (`mbDefDisregard`), so Step 2 doesn't run. It is taken as is.

## Enemies

### Tubers (ordinary non-fighter enemies)

Confirmed (`BrgPawn_NormalEnemyBase`).

| Class | Name | `master_zako_param_*` type | Table levels |
|---|---|---|---|
| `BrgPawn_Scratch` | Scratch Tuber | `ZAKO_SCRATCH` | 1–10 |
| `BrgPawn_Bone` | Bone Tuber | `ZAKO_BONE` | 1–10 |
| `BrgPawn_Hovering` | Hovering Tuber | `ZAKO_HOVERING` | 1–10 |
| `BrgPawn_Turret` | Bullet Tuber | `ZAKO_TURRET` | 1–10 |
| `BrgPawn_Reversal` | Reversal Tuber | `ZAKO_REVERSAL` | 1–9 |
| `BrgPawn_Treasure` | Treasure Tuber | `ZAKO_TREASURE` | 1–8 |

- **Stats** for table level `lvl`, from `master_zako_param_int`:
  - HP = random between `HpMin` and `HpMax`.
  - STR, DEX, VIT and LUK from the table.
  - Stamina 100.
- **Attack** is `NAKED_ATK` (10) × StatusRate × MotionRate…, so their damage comes from STR and DEX.
- **Defence** is `NAKED_DEF` (30) × `(1 + VIT × 4 / 100)`.
- **Element resistance:** they take ×0.5 from every element.
- **Name:** each row's `s_type` / `s_lvl` give the name: "Mk-`s_lvl`". `s_type` 1 is a second, much stronger
  series that reuses Mk-1…5. For Scratch Tubers, table level 10 is `s_type` 1, Mk-5: 3050–3590 HP, 19200 STR,
  4072 VIT.
- **Floors:** each floor has `zklvlmin/zklvlmax` in `master_floor` (0–5). This is the Mk level. The server picks
  the table level and sends it with the spawn.

Max HP / STR / VIT by table level:

| Level | Scratch | Bone | Hovering | Bullet | Reversal | Treasure |
|---|---|---|---|---|---|---|
| 1 | 60/15/10 | 150/16/10 | 80/18/8 | 80/10/7 | 262/18/8 | 40/30/8 |
| 2 | 134/35/36 | 360/24/23 | 207/23/18 | 216/18/20 | 802/40/18 | 120/63/16 |
| 3 | 364/196/246 | 712/203/303 | 505/198/228 | 556/173/250 | 1612/310/328 | 400/263/191 |
| 4 | 725/563/712 | 1177/770/956 | 951/584/718 | 1100/586/783 | 2692/890/1058 | 880/696/599 |
| 5 | 1197/1142/1508 | 1733/1636/2089 | 1524/1218/1568 | 1848/1207/1706 | 4042/1831/2328 | 1560/1429/1307 |
| 6 | 60/15/10 | 150/16/10 | 80/18/8 | 80/1/7 | 967/93/230 | 2440/2529/2382 |
| 7 | 328/196/246 | 427/122/182 | 354/139/160 | 261/28/118 | 1884/490/741 | 3520/4062/3890 |
| 8 | 653/563/712 | 706/462/574 | 666/409/503 | 660/280/470 | 5331/10000/1333 | 4800/6095/5898 |
| 9 | 1436/8000/1851 | 1040/982/1253 | 1450/6000/1350 | 1320/2800/1300 | 13328/28000/3333 | |
| 10 | 3590/19200/4072 | 1456/1375/1754 | 3625/17400/3375 | 3300/10500/3250 | | |

STR equals DEX in every row.

### Mid-bosses and stage bosses

Confirmed (`BrgPawn_MiddleBossBase` and subclasses). The stats come from `master_mboss_param_int` (`type`, `lvl`):
`hp`, `str`, `dex`, `vit`, `luk`, `stm`. Attack and defence are `NAKED_ATK` / `NAKED_DEF`, as for Tubers.

| DB type | Class | Name | Element rates (Slash, Blunt, Shoot, Fire, Elec, Poison) |
|---|---|---|---|
| `MBOSS1` | `MiddleBossHunk` | COEN | 0.5, 0.5, 0.5, 0.75, 0.5, 0.25 |
| `MBOSS2` | `MiddleBossJindie` | JIN-DIE | 0.5, 0.5, 0.25, 0.75, 0.2, 0.2 |
| `MBOSS3` | `MiddleBossGoto09` | GOTO-9 | 0.5, 0.5, 0.3, 0.2, 0.25, 0 |
| `MBOSS4` | `MiddleBossU10` | U-10 | 0.5 all |
| `STAGE_BOSS1` | `BossMax` | Max | 0.5 all |
| `STAGE_BOSS2` | `BossJackson` | Jackson | 0.5, 0.5, 0.15, 0, 0, 0.25 |
| `STAGE_BOSS3` | `BossCrowley` | Crowley | 0.25, 0.5, 0.03, 0, 0.25, 0 |
| `STAGE_BOSS4` | `BossGunkan` | Gunkanyama | 0.5, 0.5, 0.18, 0.5, 0.5, 0.5 |

- **Element rates:** these are the class defaults of `mAttackAttrRate`. Nothing in script changes them. 0 means
  immune.
- **Levels:**
  - The tables have levels 1–16ish and 50–65. The floor's `mbslvlmin/mbslvlmax` in `master_floor` picks the level:
    early floors 2–12, and up to 65 in the later Tower of Barbs.
  - Levels 50–65 are huge. COEN at 65 has 1,398,517 HP and 43,263,409 STR/DEX.
  - Example, U-10 at level 10: 24,000 HP, 10,000 STR, 1,000 VIT.
- **U-10 / Gunkanyama hit zones** (`TakeDamage`, after the whole formula):
  - Backpack weak spot × `dmg_rate_weakness`: U-10 2.0, Gunkanyama 5.0.
  - Body × `dmg_rate_body`: 0.5.
  - Tail tip × `dmg_rate_tail_end`: U-10 1.0, Gunkanyama 0.5.
  - Armoured parts × 0.
  - Stunned (groggy): ×1.
- **Crowley:** the attack power of hits he takes during his thunder loop (`ANI_CH_ATK_Thunder_Loop`) is
  × `thunder_damage_rate_in_loop`. It is applied before defence. That value isn't in this masters.db, and the
  class default (`Default__BrgPawn_BossCrowley`) is 1.0, so it changes nothing.

### Haters (enemy fighters)

Haters use the fighter path (Steps 1–2 with gear, decals and body stats), so the calculator treats one like a
fighter.

- **Build:** the server sends the whole build in `mDbZombie`: body level and grade, each part with its level,
  and decals. Nothing about it is rolled on the client.
- **Attack and defence scale** (`SetAtkDefCorrection`), as `(100 + value) / 100`:
  - If the Hater's own `atkup/defup` isn't 0, those are used.
  - Otherwise the floor's values from `master_floor`:
    - Generated Haters (`uid < 0`, class `CustomCharaZombie`): `zmbatkup/zmbdefup`.
    - Other players' fighters (class `CustomChara`): `peatkup/pedefup`.
  - TDM battles use `mFortAtkUpScale/mFortDefUpScale`.
  - Both scales are floored at 0.
- **Floor values:**
  - Early floors are negative, for example Metro −50 / −55 (×0.5 / ×0.45).
  - Hell / Tower floors climb into the thousands. `HVN_FLR_R03_0090` has `zmbatkup` 17006 and `zmbdefup` 5990,
    so generated Haters there do ×171 attack and ×60.9 defence.
- **Jackals** (`BrgPawn_Jackal*`) are Haters too.

## Four Horsemen (`BrgPawn_FourForcemen*.CalcDamage`)

Each Horseman first runs the normal formula (`BrgPawn_Base.CalcDamage`, Steps 1–2, using the fighter path for
defence and resistance). It then multiplies the result by its own rates. The damage is an int, so each `×` truncates.

Order, for Pale Wind (read in full; the others follow the same pattern):

1. The normal formula.
2. × the hard-damage rate, if the window is open.
3. × each matching weapon rate, in the order of the table below.
4. The soft cap.

### Their stats

They are built like a Hater with no decals:

- **Body stats:** HP, STR, DEX, VIT and LUK from `master_fourforcemen_param_int` (`type`, `lvl`, `name`).
- **Attack and defence scales:** `mBaseAtkUpScale = ATKUP / 100` and `mBaseDefUpScale = DEFUP / 100`.
  These are 100 at every level except Normal (level 1).
- **Levels:** 1 Normal, 2 Hard, 3 Nightmare, 4 Hell, then 5–8 are Hell +1 to +4.
- **Gear** (`GetFourForcemenPartId`) is fixed. Parts are at level 1, durability never drops, research level 1.
  Normal / Hard / Nightmare use the `_021` armour and `_001` weapons; Hell and above use `_022` and `_0H1`.

  | Horseman | Armour (def total, Hell) | Hell resist sum (Slash, Blunt, Shoot, Fire, Elec, Poison) | Hell stat offsets | Hell weapons (atk, split) |
  |---|---|---|---|---|
  | White Steel (D.O.D. ARMS) | 9611 | 12, 24, 12, −24, −24, 24 | HP +12%, VIT +12%, STM −12% | WP055 3760 (Poison 90 / Shoot 10), WP054 3160 (Blunt 40 / Poison 60) |
  | Red Napalm (MIL) | 9611 | 12, 12, 24, 24, −24, −24 | DEX +12%, VIT +12%, HP −12% | WP056 4044 (Shoot 70 / Fire 30) |
  | Black Thunder (FAN) | 9611 | 24, 12, 12, −24, 24, −24 | STR +12%, DEX +12%, VIT −12% | WP058 3033 (Elec 60 / Shoot 40), WP057 4104 (Elec 80 / Slash 20) |
  | Pale Wind (SPO) | 9611 | 16, 16, 16, −16, −16, −16 | VIT +12%, STM +12%, DEX −12% | WP059 3990 (Blunt 100) |

  - Damage taken per element is `100 − resist sum` %. A negative sum means more than 100%: Black Thunder takes
    124% Fire and Poison.
  - Normal-tier armour totals: White Steel 5285, Red Napalm 5337, Black Thunder 5363, Pale Wind 4281.
- **Defence:** with Hell VIT in the thousands (Black Thunder Hell: 4860 base), `1 + VIT × 4 / 100` is around ×190.
  VIT does most of their defence work.
- **Rage moves:** their attack is × `RAGEATKUPRATE / 100` while rage moving.

### Per-weapon damage rates

The rates are `param / 100`. A rate only applies when the hit comes from that weapon: its projectile, or the
attacker being in that weapon's attack or rage state. Thunder Rod and Fire Rod rates apply only to HQ level 3+ rods.
"Rage" means the weapon's skill move. Values are the same at every level except where shown as `Normal–Nightmare → Hell+`.

| Weapon | Black Thunder | Pale Wind | Red Napalm | White Steel |
|---|---|---|---|---|
| Katana (normal / rage) | 110→100 / 100 | 60 / 100 | — | — |
| Sabre rage | 100→50 (Hard+) | 100 | — | — |
| Sword (normal and rage) | 100→50 | 50 | — | — |
| Crossbow (normal / rage) | 20 / 30 (Normal: 100) | 50 / 100 | — | — |
| Assault Rifle | 30 | 45 | 100→40 | — |
| Red Napalm guns | — | 30 | 100→60 | — |
| Throwing Knife (normal / rage) | 76→20 / 55→15 | 60 / 45 | 65 / 55 | 52 / 42 |
| Thunder Rod | 56→43, 36, 28 (Hell, +1, +2…) | 36 | 72 | 72 |
| Fire Rod | 29 | 25 | 70 | 70 |
| Flame Radiation | 30 | 42 | 30 | — |
| Morning Star (normal / rage) | 95→100 / 95→100 | 100 / 100 | 100 / 100 | 50 / 40 |
| White Steel Claw (not rage) | 45 | 40 | 100→60 (Hard+: 65, 60) | — |
| Black Thunder Medusa | 100→20 | — | — | — |
| Bowling rage | 80 | 100 | 100 | — |
| Fireworks rage | 40 | 40 | 100→55 (Hard+) | 60→30 |
| Chainsaw (normal / rage) | — / 40 | 85 / 40 | — | — |
| Drill (normal / rage) | — / 40 | 50 / 40 | — | — |
| Arc Welder | — | 70 | — | 100→60 |
| Pitching Machine (ball shots / normal attack) | — | 50→15 / 100→70 | — | — |
| Yoyo, Beam Yoyo (normal attack) | — | 100→80, 100→80 | — | — |
| Shovel, Spear | — | 40, 50 | — | — |
| Pale Wind Bobsled | — | 20 | — | — |
| Taser | — | — | 100→80 | — |
| Square Timber, Nail Gun, Pecker | — | — | — | 100, 40→20, 100→60 |
| Bike rage | 100 | 100 | 100 | 100 |

- **Melee rates** check the attacker's current action state.
  - Chainsaw and Spear count the weak and strong attacks; Shovel counts the attack and the rage move.
  - Drill counts only its attack state.
  - The Chainsaw and Drill "rage" rates are for their projectiles.
- **Shot rates:** Pitching Machine "ball shots" is any baseball projectile. White Steel Claw shots also count
  as White Steel Claw.

### Hard damage (Black Thunder and Pale Wind only)

Damage you deal builds up a gauge. Filling it opens a window where damage is multiplied.

- **Adding to the gauge:** each hit adds `min(damage, DAMAGEACCUMMAX)`. This only happens when the Horseman is
  not in the window and the cooldown is over. Pale Wind also ignores hits below `DAMAGEACCUMMIN`.
- **Decay:** the gauge drains every second.
  - Black Thunder: `HP × DAMAGERECOVERRATE / 10000` per second.
  - Pale Wind: `HP × DAMAGERECOVERRATE / 100000` per second, paused while you are dead or invincible after reviving.
- **Opening the window** when the gauge reaches:
  - Black Thunder: `HP × HARDDAMAGESTARTRATE / 10000`. Hell: 30% of HP.
  - Pale Wind: `HP × HARDDAMAGESTARTRATE / 100000`. Hell: 14% of HP, then 12.5% at +3 and 11% at +4.
    Each time the window opens, the threshold rises by `HARDDAMAGEADDRATE`, up to `HARDDAMAGEMAXRATE`
    (Hell: +2%, max 20%).
- **The window** lasts `HARDDAMAGETIME / 100` seconds.
  - Black Thunder: 6 s.
  - Pale Wind: 4 s at Normal, 2.5 s at Hard, then 3.0 s down to 2.2 s across Hell.
  - Damage in the window is × `HARDDAMAGEADJUSTRATE / 1000`: Black Thunder ×1.3, Pale Wind ×0.2 (Normal ×0.3).
- **Cooldown:** after the window ends, the gauge can't fill for `DAMAGEACCUMINTERVAL / 100` seconds
  (Black Thunder 10 s, Pale Wind 4–14 s).

### Soft cap (all except White Steel)

Black Thunder, Pale Wind and Red Napalm compress big hits:

```
if D > 1000:  D = trunc(1000 + (D − 1000) / log₁₀₀(D − 900))
```

| Raw damage | After the cap |
|---|---|
| 2,000 | 1,657 |
| 5,000 | 3,214 |
| 10,000 | 5,546 |
| 50,000 | 21,890 |

White Steel has no cap.

### Other

- `GetElectricDamageRate` = 0.75 only shortens their shock stun. It doesn't change damage.

## Still not read

- Whether the four non-whole `_c` values above are truncated or rounded. This needs one in-game reading.
  - The client reads masters.db itself (SQLite is built into the exe).
  - Its column table (`0x1415a5f20` onward, helper `0x1415af8f0`) gives every `_c` column, and the crafting and
    level-up material counts, type 1, a 4-byte number. `atk`, `atk0` and most others are type 0.
  - The code that turns that number into the whole percent the script sees wasn't found.
  - Even as a 32-bit float, 1.135 × 100 comes out at exactly 113.5, so the float format alone doesn't settle it.
- Moves whose attack ID is set by state code instead of the notify (finishers, throws, some specials).
- How fast poison build-up fades. The code is native.
