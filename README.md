# LET IT DIE Offline Save Editor

A save editor for **LET IT DIE (Offline edition)** that runs entirely in your browser. There's nothing to install and no Python. Your save never leaves your computer.

**Use it online:** https://oberlinx.github.io/let-it-die-save-editor/

You can also download `index.html` and open it straight from your PC.

## How to use

1. **Close LET IT DIE.** The game writes the save when it exits and would overwrite your edits.
2. **Back up your save.** Copy `brggame.sav` (or your numbered `.sav`) somewhere safe.
3. Open the editor and click **1. Load masters.db**. It's in
   `...\steamapps\common\LET IT DIE\BrgGame\Content\masters.db`.
   The browser remembers it after the first time. Use **Forget masters.db** to stop that.
4. Click **2. Load your save** and pick your `.sav` from
   `...\steamapps\common\LET IT DIE\Savedata\`.
5. Check the **Save check** panel (see below), make your changes, then click **Download .sav**. A list of everything you changed appears first so you can check it; you can also save a backup of the original from there. The file downloads as `brggame_<date>_<time>.sav` so older downloads are never replaced. Rename it to your save's name (e.g. `brggame.sav`) and put it in place of your save. A copy is also kept in **Download history** (see below), so you can go back if an edit goes wrong.

These steps are also in the editor under **Steam users: how-to**.

**Moving from PlayStation to Steam?** See [Moving a PlayStation save to Steam](docs/ps-to-steam.md) for the whole process, step by step. The same guide is in the editor under **PlayStation to Steam: how-to**.

**PSN players:** your save has to be decrypted first (see [PlayStation saves: step by step](#playstation-saves-step-by-step), also in the editor under **PlayStation users: how-to**). You'll also need a copy of `masters.db`, which only comes with the PC version. If you don't have the PC game, ask in the [LET IT DIE Discord](https://discordapp.com/invite/gdMZBbK) or DM u/Oberlinx on Reddit.

## Getting around

- **Five groups** (Account, Items, Fighters, Run & Floors, Tools) with the tabs of the open group underneath. The editor remembers your last tab and fighter.
- **Search** (Ctrl+K or `/`): type a tab or a setting (for example "bloodnium" or "storage") and jump straight to it.
- **Status bar** at the bottom: how many unsaved changes you have, the Save check result, a **Changes** button and **Download .sav**. The browser warns you if you try to leave with unsaved changes.
- **Changes** (button or `C`): everything that differs from the save as you loaded it. **Undo** puts one value, or one fighter, back. Floor moves, boss locks, the lucky run, End the run, Rewind, Free continues, stew changes, carried Kill Coins, SPLithium and Bloodnium, and the store refill are listed under *Applied when you download* with a Cancel button. **Start over** reloads the original file.
- **Max everything safe** (Account tab): shows exactly what will be raised to the game's own limits (from masters.db), lets you untick anything, then applies it. Fighters are an extra, unticked option.
- **Allowed ranges** are shown under number boxes. The editor only accepts values the game can hold.
- **Pinned tab bar:** the section and tab buttons stay at the top of the window while you scroll (on a computer; on a phone they scroll away to save room). The header with the Load and Download buttons scrolls away with the page; Download, Changes and the Save check stay in the status bar at the bottom. A small dot on a tab or section means you changed something there.
- **Save check** in the status bar is a button: click it to jump to the next problem or warning (click again for the one after). The panel stays closed unless there is a real problem.
- **Recent saves** (header button): the last 4 saves you loaded, kept in this browser only, so you can reopen one without finding the file. There is a switch to stop remembering, and Forget all.
- **masters.db mismatch warning:** if the save uses many parts, decals or beasts your masters.db does not know, the Save check says it is probably an older or different masters.db.
- **Pictures:** weapons, armor, blueprints, materials, mushrooms, beasts and decals show the game's own icon next to their name in the lists and searches (Storage, Rewards, Research, Stews, Collection, Mystery Bags, Death Boxes and a fighter's Death Bag). An unrevealed blueprint shows the game's unknown-blueprint icon. Kill Coins, SPLithium, Death Metal and Express passes in the Reward Box, Mystery Bags and Death Boxes show their icons too, and so do Kill Coins, SPLithium, Bloodnium and Recycle Points on the Account tab. The VIP tab shows the silver 1-day and gold 30-day pass tickets. The Weapon Mastery list shows each weapon type's icon, the TDM rank shows its medal, and a badge beside the account ID says whether the save is from Steam or PlayStation. The pictures are built into the page, so they work offline. They come from the game's own files, except the Recycle Points symbol, which is from the [LET IT DIE wiki](https://letitdie.wiki.gg/wiki/File:RE.png), and the Steam and PlayStation marks beside the account ID, which are from [Simple Icons](https://simpleicons.org/) and belong to their owners. The [LET IT DIE Viewer](https://oberlinx.github.io/let-it-die-model-viewer/) has the full catalogues.
- **? help tips** next to the less obvious settings (hover, tap or tab to one).
- **Quick tour:** the first time you open the editor on a computer, a short tour points out loading masters.db and your save, the tabs, search, the status bar and the download review. Skip it any time with Esc; the **Take the tour** button in the header plays it again.
- **Keyboard:** Ctrl+S download, `[` `]` previous/next tab, `1`-`5` groups, `?` help.
- **Light or dark theme** (button in the header), larger touch targets on phones, and you can **drop** a `.sav`, `.json` or `masters.db` anywhere on the page.

## Tabs

The tabs are in five groups, in the order the editor shows them. Press `1` to `5` to jump to a group.

### Account

The account itself and its progress.

| Tab | What it does |
|---|---|
| Account | Kill Coins and SPLithium with their bank and tank levels, TDM points and rank, and weapon mastery (setting a level also sets the mastery points behind it, which is what the game reads). **Account name** (up to 16 letters, numbers, spaces, - _ .; your own zombies take the new name too, and on a PlayStation save so does the PSN online name stored in the save), **Team** and **Favorite team** (confirmed in game: the game shows and keeps all three, and a TDM attack works after a team change). Changing team gives a new join date and keeps the save consistent: a fighter of yours still kidnapped follows you to the new team, and if the team you join is the one holding it, the kidnapping moves to another team; a Restroom prisoner from the team you join moves to another team; and if you join your favorite team, your old team becomes the favorite (the game never has your own team as the favorite). The review list shows each of these, and Undo on the team line puts them all back. The account ID stays locked. **Restroom** (the prison): set its size from 1 to 6 cells (raising it is free and instant, with no Kill Coins and no building time; lowering removes the last cells and, if one holds a prisoner, asks whether to release it first; the game always shows at least one cell), and see each prisoner with its cell's SPLithium and ransom. **Release** frees a prisoner the way the game does: the fighter and its body record go, the cell goes back to built and empty, and the SPLithium in the cell is added to your account up to the tank's cap. Releasing works at any time. Changing the size and releasing prisoners are confirmed in game (size 6 down to 1 and back up; releasing all three prisoners of a save); releasing a prisoner as part of lowering the size is not yet tried. Release does not copy everything the game does when it frees a prisoner: the game also records a Silver Lost Bag for it (delivered to the Reward Box) and lowers the rank points. Taking cells away isn't something the game does itself, so keep a backup |
| VIP | Express Pass: None, 1-Day or 30-Day, passes held, expiry, auto-renew. **Free Continues:** set how many free continues the continue screen offers per day (all available today), up to 9,999. Confirmed in game. They last until the game's daily reset (the first login of a new day sets them back to 0), so set them again each day |
| **Dates** | Every date in the save, with fixes for time-jump damage (future dates, dates past 2038, overflowed negative dates) |
| **Stats** | Read only (apart from Research done, which follows your research edits): everything the game counts about your play (totals, floors and travel, Kill Coins and SPLithium earned and spent, kills by enemy type, deaths by cause, TDM record, fighter history) and your most used decals |
| **Waiting Room** | Unlock Waiting Room decorations (wall, floor, pillar, fountain, flag, poster, giant object, neon, potted plant, RC car) and choose which one each spot shows |
| **Stamp Rally** | Kiwako's Tower Stamp Rally, floor by floor (1F-40F is Stamp Rally I, 41F-50F is Stamp Rally II). Set each floor to not stamped, perfect, or off by 1-16 (how far off the stamp landed, as the game stores it); stamp a 10-floor section or every floor at once. **Reset** a single floor, a section or the whole rally: the stamps are cleared and every bonus that includes them can be earned again. The Bonuses table lists all 12 rewards (50,000 Kill Coins for every 5 floors, and the Grim Reaper's Scythe and X-Ray Glasses blueprints for finishing each rally and finishing it perfectly) with your progress and whether the game has already given each one. Set a bonus to **Not given** to earn it again, or use **Send reward** to put it in the Reward Box now |

### Items

Things you own, make or receive.

| Tab | What it does |
|---|---|
| Storage | Storage Box contents and capacity; add weapons and armor at a chosen in-game +n (only levels the part can reach are offered; they arrive with full durability and ammo), blueprints, mushrooms, beasts and items; repair and refill ammo on everything stored. The Contents list has two views: **By slot** (one row per slot, with a remove button) and **Totals** (one row per different thing with how many you hold, grouped by level for weapons and armor, with **−**, **+** and **✕ all** buttons). A line beside the switch counts the box by kind, and the search filters both views |
| Rewards | Send to the Reward Box: weapons and armor at a chosen in-game +n (arriving with full durability and ammo), blueprints (normal or unrevealed), items, mushrooms, beasts, decals (marked Premium or Normal; the game gives one decal per Reward Box entry, so a quantity of 5 adds 5 entries, up to the box's 50-entry limit, and the Save check can split older multi-quantity decal entries), Kill Coins, SPLithium, and Lost Bags of any rarity (random contents from the game's odds, or chosen). Only things the PC game can hand out are offered, and levels an item can't reach are hidden. PS-only parts, blueprints and decals need **Include PS-only** |
| **Mystery Bags** | Lost Bags from Tokyo Death Metro: see what each rarity will give, set any slot, fill all, or reroll from the game's odds |
| **Death Boxes** | See each box's reward and unlock time, open now, change or reroll the reward, add or remove boxes |
| Decals | Skill decal stock, opened on **what you are missing**. Show **Missing / Owned / At max / All**, rarity chips (r1 to r5, with **r4 and up**), category (the game's own: Quest support, Resource accrual, Special strengthening, Resistance, Athleticism-related), source (**Collab** = the letter series in the decal book, **Purchase** = L01 and L02), and a name filter; sort by rarity, category, A to Z or book number. A summary line says how many are missing by rarity. Every row shows its decal book number. Premium decals are marked. PlayStation-only decals are hidden unless **Include PS-only** is ticked (it starts ticked on a PS save); ones already in the save are tagged and can be set to 0. **Apply to all shown** sets exactly the rows on screen (it asks first when that is 20 or more), so "missing r5" then Apply gives you every rare decal you lack |
| **Stews** | Mushroom Stew decal queue: see upcoming pulls, dedupe, move a rarity to the front, stack, reroll, clear, undo, and **Rebalance (pity)**, which spaces good pulls and NEW decals through the queue. **Export to CSV**: every pull in the queue (next pull first, with NEW / own / dupe) and the game's odds for every decal in the pool |
| Research | Blueprint research (Chokufunsha) unlocks and levels, with the **Funshots** (Research Stamp) they give. Every level the editor adds also counts up **Research done** on the Stats tab, and every newly developed part the game's developed-parts counter, the way the game does (removing research never lowers it). Each researched part adds its Funshot once (Slash and Shoot +0.4, Hit +0.8, Head, Body and Legs +0.2); upgrading a part adds nothing, and some parts give none. Any research change sets the Funshots to what research gives. Armor researched to +4 unlocks its Armor Skin, as in the game. Blueprints the game knows about but you haven't developed are marked (**blueprint known, not developed** or **unrevealed blueprint**); ticking one develops it at +0, and unticking it puts it back the way the game had it. **Level known research:** pick a tier (how far along the upgrade chain: Jungle Machete is Tier 1, Jungle Machete E Tier 2 and so on, then Uncap) and every developed or analyzed blueprint shown is researched up to that tier at max; Uncap lets you choose its level (+5 to +24). Unlike Max all, it never adds unknown or unrevealed weapons or armor. **Include:** chooses which upgrade chains count: by default it skips single-tier gear (TDM weapons, Jackal D gear, Hell and Napalm armor, masks N…, which any tier would max), or pick all weapons and armor, only gear with 3+ tiers, or only full 4-tier chains; a line under the row says how many are left out and names some, and gear left out keeps its Uncap part as it is. It works on the list shown (sub-tab and filter) like the other buttons, follows **Include PS-only**, never lowers research, shows a preview with **Show details** first, and has a one-step **Undo** until your next research edit. Tiers come from your masters.db, so modded or added tiers are picked up. Not yet tried in game, so keep a backup |
| **R&D Materials** | How many of each material it takes to finish research, what you have (Storage Box and the Death Bag of the fighter you're playing, as the R&D screen counts it) and what's **missing**. Count the **next step only**, your **known parts**, their **whole upgrade chains** (the default), **everything**, or just **pinned parts**; filter by part type and maker, with switches for Uncap, unrevealed blueprints and PS-only. Open a material to see which parts need it at each level and their SPLithium. **Next steps** lists what you can research now or are only a few materials short of, with search, sorting and an affordable-SPLithium switch; tick several to check them together. **Pinned parts** are ranked, so what you have goes to the most wanted first (pin here or on Research; kept in your browser), and the **Shopping list** button at the top shows just their materials, which **Export shopping list** saves as a CSV of their own. **Spare materials** shows what you hold beyond anything research still needs. **Export to CSV** saves the list. Two things edit your save: **Send missing** puts the materials shown in the Reward Box or straight into the Storage Box, and **Research** finishes a step, paying its materials (Death Bag first, then the Storage Box, as the game does) and SPLithium, counting it in your account totals and crediting a research quest you have taken (not on a save paused in a run). Researching from the editor and filling the Storage Box this way haven't been tried in game yet, so keep a backup. The costs come from the game's own formulas ([docs/rnd-costs.md](docs/rnd-costs.md)), checked against the in-game R&D screen |
| **Collection** | **Magazines** (Tales From The Barbs and the YB Catalogue): set each page to not found, new or read. The game pays 50,000 Kill Coins when you pick up a volume's last page yourself; for volumes finished here, **Send reward** puts that bonus in the Reward Box. **Mushroom and Beast books**: eaten raw / grilled for each entry, with **Eat everything** to complete both books |

### Fighters

Your fighters and what they do.

| Tab | What it does |
|---|---|
| Fighters | Fighter Freezer, in collapsible sections (Profile, Stats, Equipment, Skill Decals, Fighter Inventory; the editor remembers which are open): fighter model and gas mask; grade and limit break; stats as dropdowns limited to what the grade and limit break allow, with level worked out from the stats; decals, bags and inventories, with **Repair & refill all** (full durability and ammo); equipped weapons (all 6 weapon slots and which one is in each hand) and armor; the fighter you play is starred and opens first; raise the freezer level (adds hangers), add a new fighter into an empty hanger (the way the Fighter Depot does), delete a fighter the way the game does, and recover a dead fighter (Hater) for free. **Max all fighters** (confirmed in game) sets every fighter to Grade 6, Limit Break 4 and the highest stats, decal slots, Death Bag and rage at once. **Armor Skins** in use (head, body, legs) can be chosen from the skins you've unlocked (armor researched to +4) |
| **Layouts** | A library of fighter loadouts: 6 weapon quick slots (and which one is in hand), head/body/legs armor, and decals. Make one from scratch or save a fighter's current loadout, edit or duplicate it, and export/import the library as a `.json` file (it's kept in your browser, so it works across saves). Apply a layout to any fighter: weapons and armor come from **stock** (the fighter's Death Bag, then the Storage Box), are **created** new (full durability and ammo), or stock first and then created; decals the same way from the decal stock. The usual equipment rules still apply (right slot, not broken, stat requirement met counting the layout's decals), and anything that fails is skipped with the reason. **Preview** first, **Undo** after; the review before download lists every change. Confirmed in game |
| **Defense** | Tokyo Death Metro defense: set the lineup (up to 9 defenders: one wave 5, the other 4) from your freezer fighters, choose the defense alarm and which defender carries it, max the alarm time (5 days) and kidnap protection (12 hours). Only alarms unlocked at your deepest floor can be picked, and the tab stays locked until Tokyo Death Metro is open |
| **Quests** | Current quests (progress, complete, drop), take a new quest, and quest history (times taken / cleared) |
| **Dead Fighters** | Browse the dead fighter archive: yours and other players', when and where they died, Kill Coins carried, and stats, gear and decals when the game kept them (view only) |

### Run & Floors

Where the save is in the tower.

| Tab | What it does |
|---|---|
| **Location** | For a fighter paused mid-run on a Heaven boss floor (quit the game while standing there): move them to another boss floor of the same route that uses the same map. Regular Heaven (TENGOKU) has one boss map every 5 floors from 55F to 450F; each NEO route (D.O.D, W.E, C.W, M.I.L.K) has map A on 55F, 65F ... 135F and map B on 60F, 70F ... 140F, and only floors with the same map are offered, labelled by route and map. The floor you're on is already built, so only floors where its arena can appear are offered (on regular Heaven a Don floor moves only to 100F and up). **Screamer Pit floors:** regular Heaven uses one set of five pits below 100F and another set from 100F, built on the same map with the same spawn points; a pit floor can be moved across that line and is turned into its twin from the other set (marked *pit converted*; confirmed in game). Planned boss floors that move to a floor where their arena can't appear are re-picked for it (a Don below 100F becomes a mid-boss). The waiting boss is set to the new floor's level, and the unopened treasure boxes and boss drop can be rerolled from the new floor's own drop table (deeper floors roll better rewards, including rare blueprints), with **Reroll again**. Your records (deepest floor, clear times) are left as they are. The run's Exploration Bonus is based on the floor you end on, so moving deeper raises the Bloodnium bonus. Confirmed in game; keep a backup. Rolled rewards are hidden until **Show rewards (spoilers)** is ticked; until then the tab only says how many rewards each floor has. Each boss floor's extra-large chest is called a **Legendary Chest**, as on the game's map; rare ones get a yellow **rare** tag (the game shows their text in yellow), blueprints get a **BLUEPRINT** tag, and metals and Death 'Roids are shown in their colour (orange 'Roids and Platinum in orange, 44CE in gold). Don floors have three large chests and mid-boss floors two, as the game places them. **Lock boss floors (confirmed in game):** for a fighter paused anywhere in Heaven, make the run's upcoming boss floors **Don only** (main bosses), **Mid-boss only**, **Screamer Pit only**, or Don or mid-boss, or **Completely random** (not yet tested in game): every upcoming boss floor, including the ones the game already planned, is drawn again as a Don, a mid-boss or a Screamer Pit with even odds between the kinds that floor offers, ignoring the game's own odds. For Dons and mid-bosses you can also pick **one boss** (confirmed in game): COEN, JIN-DIE, GOTO-9 or U-10, or their Mk-2 Dons. A floor that can't have that boss gets its other version (below 100F a Don becomes the same boss as a mid-boss); NEO routes only have their own group's boss, so other floors keep any boss of the kind, and the table marks them. Regular Heaven has no Dons below 100F, so with Don only those floors become mid-boss floors. Each upcoming boss floor's arena is redrawn from the game's own choices for that floor (`master_ref_boss_area_setting`), with its rewards drawn from the floor's tables; the floor you're on and the NEO routes' fixed map B floors stay as they are. It can also write every remaining boss floor of the route; the game keeps them, so the lock lasts the whole run. Choose what the floors it writes get: **all rewards rolled now** (Legendary Chest, large boxes and boss drop, from the floor's own tables), **only the Legendary Chest**, with the game rolling the large boxes and boss drop itself, or **none**, which leaves the boxes and boss drop to the game but gives those floors no Legendary Chest (the game doesn't make one itself). All three confirmed in game. **Spoiler free** works like Legendary Chest only, but the editor never shows what was rolled, even with spoilers on, so you find out in game. Rare Legendary Chests (yellow on the game's map) come up at the game's rate, and a planned floor's own rare flag is never changed. Only the save is changed, never masters.db. The lock is off while the run is set to end. **End the run (confirmed in game):** send the fighter in a run back to the Waiting Room the way the game does when a run ends (Death Bag kept, carried Kill Coins banked up to the Bank's limit, carried Bloodnium added, the run's floor data cleared). This is the fix for saves that crash on load because the game can't resume the run (renewing the Express Pass doesn't fix it); the tab shows what would be lost before you tick it. **Go back to the last boss floor (confirmed in game):** for a run that crashed on a normal (randomly built) floor, which is what makes those saves crash, keep the run instead: the fighter is put back on the run's last boss floor, paused there with its boss already beaten, and the floors after it are played again. The Death Bag, carried Kill Coins and Bloodnium stay. On NEO routes, a last boss floor on map B falls back to the map A floor before it, and the skipped map B floor keeps its rewards **I'm feeling lucky:** a button that appears when a fighter is paused in a Heaven run and at least one blueprint you don't have can still drop on its boss floors. It plans every remaining boss floor of the run (floors the game already planned are kept as they are) and hides a few unknown blueprints in the large boxes and treasure enemies, without telling you how many or where. Up to 3 on a NEO run and up to 5 on regular Heaven, fewer the closer your collection is to complete, and unknown blueprints already in the plan count toward that limit. Press it again to roll it again; it works with Lock boss floors and floor moves, and it is hidden when nothing could be placed or the run is set to end or rewind. On a NEO run, while the button shows and you are still missing a mask blueprint, an **Include masks** box appears (unticked each time the page loads): if the press hides anything, one of the blueprints is a mask you don't have, counted toward the limit. Masks don't drop on NEO floors in the normal game, so this box deliberately places one outside the normal loot pool, in a large box or treasure enemy. It never appears on regular Heaven runs. The review, the Changes list and the Raw data / JSON compare views never show what was hidden, so if you load the downloaded save back with **Show rewards (spoilers)** ticked, the Location tab can reveal it. **Rare Legendary Chests:** a boss floor the editor writes (a boss lock on floors the game hasn't planned, the lucky button, or the go-back floor) is marked rare, like the game's yellow Legendary Chests, whenever its featured reward is an Orange or Platinum Metal or Orange 'Roids and that floor's rare table can give it. Floors the game wrote are never changed, and a floor the editor replaces keeps its flag. |
| **Current Run** | Only shown when the save is in a run. In a proper saved run (or a crashed run you've put back on a boss floor with Location's rewind) you can **edit what the fighter carries**: Kill Coins, SPLithium and Bloodnium (confirmed in game). The game lets a fighter carry more than the bank holds but loses what doesn't fit when the fighter returns (confirmed in game: with 5,000,000 carried, the bank came back full at about its 2.5 million limit and the rest was lost), so the editor doesn't stop you at the bank limit. It warns under each box instead, with the amount that would be lost, and tells you to raise the Bank level on the Account tab first (the warning follows the Bank level you set there). Boxes are hidden for a crashed run that hasn't been put back, and when End the run is ticked. **Store purchases left** shows how many of the weapon and armor store's 3 purchases a run has left (the game keeps the count in the save flag `SGF_PRAR_RESEARCH_BUYABLE_COUNT`: 3 is full, 0 is locked) and has a **Refill the store to 3 purchases** button (confirmed in game: the store offered 3 again). The store fills up again by itself every 5 floors after a boss, so a run can buy more than 3 in total; this is for a run that has used its 3 and doesn't want to wait. Pause at a solo shelter, load the save here, refill, download and put it back. The box shows for a proper saved run, or a crashed run you've put back on a boss floor; it is hidden when the save has no store count yet, and End the run doesn't hide it. Only that one flag is changed. Everything else on the tab is read only. The fighter (HP the game saves as 999,999 is shown as Full), floor and whether the save was paused or closed without pausing; Kill Coins and Bloodnium carried, enemies killed, play time, EXP gained, force-closes; Bank, SPLithium and Bloodnium at the start of the run and now; when the run began, was last resumed and the current floor was entered; the items the run has left in the tower; the fighter's Death Bag; what's on the current floor right now (unopened chests, zombies and Jackals, with the Jackals' rewards behind their own spoilers box); an **If you bank this run** table (what the Bank, SPLithium tank and Bloodnium would hold if the fighter came home now, the room left and anything that would be lost, following any carried amounts you edited); the run's pace (Kill Coins per hour and per floor, Bloodnium and kills per hour, and an estimate of when the Kill Coin bank fills; breaks aren't counted); and, for each floor visited, the Haters met and the **enemy spots** (the places regular enemies and zombie fighters can appear on that floor, from its saved layout: not a kill count); the map's next boss-floor rewards (hidden until you tick **Show run rewards (spoilers)** on the tab, which is the same setting as the one on Location and also decides whether they go into the CSV); and every floor visited with the map it used and when it was cleared. **Export to CSV** saves all of it (the map rewards only when **Show rewards (spoilers)** is ticked) |
| **Jackals** | Each Jackal carries one reward. Pick what it drops from what that Jackal can carry, or reroll it (or all) with the game's own odds. Weapons and armor drop at +0 with full durability and ammo; blueprints can be set to drop unrevealed. Only holds on the floor you save on: the game re-rolls every Jackal's loot when a new floor is generated (tested), so kill the Jackal you edited before using the stairs or elevator |

### Tools

Viewing, comparing and inspecting saves.

| Tab | What it does |
|---|---|
| **Screenshots** | View and export Kiwako's large-stamp photos stored in the save (view/export only; they can't be deleted because the game refers to them) |
| **Compare** | Load a second save, see what differs, and copy ticked parts into the save you're editing (account values, fighters with their gear, research, decal stock, Waiting Room decorations, Reward Box and Storage items). You can also choose which account the downloaded save belongs to, to move progress onto another account, or **clone the whole second save onto the account you're editing**: everything comes from the other save, but the account ID, name and Steam/PSN IDs stay yours, so the game loads it as your save. Cloning a PlayStation save onto a PC account warns you first and lists any PS-only content; [the PlayStation to Steam guide](docs/ps-to-steam.md) walks through it |
| **Raw data** | Read only, for power users: browse the whole save as the game stores it, field by field (click a name to open it, a breadcrumb to go back; big lists 200 at a time). Search keys and values, copy a value or its path, or download any part as `.json`. Numbers that look like dates show the date. **Show with your edits** shows the save exactly as Download would write it. Nothing can be changed here on purpose; the other tabs check every change against the game's rules |
| **JSON compare (advanced)** | For advanced users, read only. Compares two saves field by field the way the game stores them: this save (as loaded, or with your edits as Download would write it) against a second save, the save loaded on the Compare tab, or the other version of this save. Lists of records are matched by their id, so a reordered list isn't reported as changed. Each changed object is shown side by side, a line per field, with changed lines highlighted and unchanged ones folded; filter by section, by kind (changed, only on the left, only on the right) or by path, open any object to browse it side by side, and download the differences as text. **Search** finds keys and values in both saves. Comparing "as loaded" with "with your edits" shows exactly what your edits change. A warning reminds you that editing a save's JSON by hand can corrupt it |

## More detail

### Save check

When you load a save, a **Save check** panel above the tabs lists anything the editor knows to be wrong. Each entry is a Problem, Warning or Note, links to the tab that deals with it, and many have a one-click fix (applied when you download). Use **Re-check** after making changes.

- **Dates:** dates left by time jumping (in the future, past 2038, or overflowed negative). These can crash the game. Fix: set them to now.
- **Research:**
  - parts missing their "next level" marker (fix included); on a PC save, PS-only parts missing it (fix included, only matters for modded games);
  - blueprints researched past the highest level their part can reach (fix: cap);
  - Funshots that would be counted twice or are higher than your research gives (fix included), and a note when they're lower than your research gives;
  - **Research done** (the counter on the Stats tab) lower than your research levels add up to, which happens with research made by tools; a note only, since the number is cosmetic (fix: set it from your research levels, never lowers it);
  - Armor Skins in use that are no longer unlocked (fix included).
- **Weapons and fighters:**
  - weapon mastery level that doesn't match its points (fix: sync);
  - weapons or armor above their part's highest level (fix: cap);
  - gear a fighter couldn't wear (fix: unequip);
  - fighters at a grade or limit break the game doesn't have, which another tool probably wrote, since the game looks up stats and limits by class, grade and limit break (fix: set to the nearest real grade);
  - prisoners in your restroom saved as the wrong kind of fighter: a captured fighter is a prisoner copy (state DUMMY), never a defender or in the freezer, and the game can fail when you release one saved otherwise (fix: make them prisoners again and take them out of the defense lineup);
  - fighters with more decal slots, Death Bag or rage than their type, grade and limit break allow (`master_body_detail`; only Skill Masters gain rage, up to 8 at Limit Break 4). The game never writes these; they come from other editors or old editor versions. The save is left as it is unless you use the fix (bring them back within the limits);
  - more decals equipped than the fighter's decal slots (fix: take off the extras; premium decals go back to the stock);
  - stats above the cap for the grade and limit break, counted without the stat bonus (fix: set to the cap), and a saved level that doesn't match the stats and upgrades (fix: recalculate). Fighters taken from other players (CONCILIATE) and DUMMY fighters follow other rules and aren't checked;
  - weapons or armor with more durability, ammo or spare ammo than the part allows (`master_part`; fix: set to the maximum);
  - gear equipped from an item that isn't in the fighter's Death Bag (fix: unequip);
  - fighters over their Death Bag size (a note with **Renew the Express Pass** when it only fits with a pass that ran out);
  - items in two places at once;
  - freezer hangers naming a fighter that isn't in the save (or one already in another hanger) and Storage Box slots naming an item that isn't stored (fix: empty them);
  - fighters added by an older editor without a freezer slot (fix included);
  - more than 9 defenders (fix: keep the first 9);
  - a defense lineup out of step with the defenders: a place naming a fighter who isn't in the save or isn't a defender, two defenders in one place, a defender who isn't in the lineup, or more than one alarm carrier (fix: drop the bad places, send stray defenders back to the freezer, keep one carrier);
  - a defense alarm this masters.db doesn't know (fix: remove it);
  - no fighter, or more than one, set as the fighter in use (fix: keep one, or pick one).
- **Runs:**
  - a fighter whose run was closed or crashed without pausing 3 or more times. The game cuts that run's Bloodnium, and much harder from 10. Fix: reset the count.
  - a save in a run that ended without pausing. The game tries to resume it on load, and saves like this can crash, most likely when it stopped on a normal floor. Fix: **End the run**, or **Go back to the last boss floor** on the Location tab to keep the run (both confirmed in game).
  - a run planned past the game's own plan (the game plans the next 3 boss floors ahead; more were written by an earlier boss floor lock): a note, with **Let the game plan them** to remove the extra floors on download.
- **Account and items:**
  - Kill Coins or SPLithium over the Bank or Tank limit (the Bank's limits come from `master_safe_level`, the SPLithium tank's from `master_spirit_tank_level`, so a modified masters.db is followed), and a saved Bank or tank limit that doesn't match its level (fix included);
  - decal counts negative or over the cap;
  - Reward Box items in a format the game can't read (fix included), weapons or armor that would arrive with 0 durability (fix included), and items the game can't hand over (fix: remove);
  - death boxes in an old format (fix included);
  - Waiting Room spots with no decoration (or two) in use;
  - items, decals, quests, stew results or Lost Bag rewards this masters.db doesn't know.
- **Notes:** a fighter in a run carrying more Kill Coins, SPLithium or Bloodnium than the bank can hold (the excess is lost when the fighter returns), death boxes ready to open, quests ready to report, broken characters or fighter stats repaired while loading.

### Save report

**📋 Save report** (top bar) makes a plain-text summary of the loaded save to paste when asking for help on Reddit or Discord: platform, whether your masters.db matches the stock PC game, account totals, every fighter, the current run (floor, paused or crashed, last boss floor), Funshots against what research gives, and every Save check result. It never includes account, Steam or PSN ids, and **Hide account and fighter names** takes the names out too. **Copy to clipboard** or **Download as .txt**. It says if you have edits that aren't downloaded yet.

### Download history

**🕘 Download history** (top bar) keeps a copy of every save you download, plus the save as you loaded it (the first time you download from it), in this browser. The last 12 are kept, with when they were made, the account, and what changed. **Download again** gives you the file to put back in the game; **Open in editor** loads it to keep editing. Copies stay on your computer, in this browser only (a private window may not keep them); untick **Keep a copy of every download** to stop, and remove entries or clear the list at any time. Your downloaded files are never touched.

### PlayStation saves

The editor detects PlayStation saves. On a PS save, the **Include PS-only** boxes (Research, Decals, Rewards, Waiting Room) start ticked and PS-only content isn't flagged. On a PC save they start unticked and PS-only content is marked so it can be cleaned up.

### PlayStation saves: step by step

LET IT DIE Offline Edition is a **PS4 game** (a PS5 plays it through backwards compatibility), so its save is a **PS4 save** on both consoles and can be copied to a USB drive. Sony does not allow PS5-native saves on USB. The PSN save transfer from the online game ends on **30 November 2026**. You need a USB drive formatted FAT32 or exFAT (not "extended storage"), a computer and a PC `masters.db` that matches your game version. No PlayStation Plus subscription is needed.

**Part 1: copy the save to USB.** Plug the drive into the console. Go to *Settings > Saved Data and Game/App Settings > Saved Data (PS4)*. On a PS4 choose *Upload or Delete from Console Storage > Copy to USB Drive*; on a PS5 choose *Console Storage* and the *Copy to USB Drive* tab. Tick the LET IT DIE save and press Copy. On your computer you will see a `PS4` folder. **Copy it somewhere safe as your backup and never edit it.**

**Part 2: decrypt.** On [garlicsaves.com](https://garlicsaves.com) create a free account and log in. Decrypting needs no profile. Open *Decrypt* and drop in `savedata.bin` and its matching `savedata` file from your USB copy (or a zip holding them). Leave **Include sce_sys folder** ticked (Encrypt needs it later) and **Ignore second-layer checks** unticked, then click *Start Decrypt*. You get your decrypted save: `brggame.sav` plus an `sce_sys` folder. Keep them together.

**Part 3: edit.** Load `masters.db`, then `brggame.sav` here. Make your changes and click **Download .sav**; read the review window and Save check. Rename the download to `brggame.sav`, put it in the folder from Part 2 (replacing the old one) and zip `brggame.sav` and `sce_sys` so both sit in the root of the zip.

**Part 4: re-encrypt and copy back.** First set up your profile once: on the Garlic Dashboard add your PSN account under *PS4 Profiles*. The profile name is your PSN online name, and the Account ID is the 16-character name of the folder inside `PS4/SAVEDATA/` on your USB drive (the one above `CUSA03769`). Then open *Encrypt*, choose your profile and drop in the zip. Leave **PS5 save** unticked. You get `LET_IT_DIE_CUSA03769_enc.zip`, with your own account put back into the folder it builds. Extract it to the **root of the USB drive** so the drive shows `PS4/SAVEDATA/<your account folder>/CUSA03769/` holding `savedata` and `savedata.bin`. On the console go to the same Saved Data (PS4) menu, choose the USB drive, *Copy to Console Storage*, tick the save and confirm. Start the game and check your fighters before you delete your backup.

**If something goes wrong:** if the console does not list the save, check that `PS4` is at the top of the drive; if Garlic rejects the zip, `brggame.sav` and `sce_sys` must be directly in it, not inside another folder; if the game rejects or resets the save, copy your backup back the same way and try again from the original files.

### Decals

The Decals tab opens on **Missing**, rarest first, so the first thing you see is what you still lack. The summary line above the list counts your missing decals by rarity (PS-only decals are counted on a PS save and left out, with a note, on a Steam save). Each row starts with its **decal book number** as the game shows it: plain numbers 1 to 314, or a letter and a number (for example L02 is Ultimate Fighter's Return).

- **Show:** Missing (0 copies), Owned, At max (99) or All.
- **Rarity chips:** tick any of r1 to r5; each chip shows how many decals it would give with your other filters. **r4 and up** ticks r4 and r5.
- **Category:** the game's own five groups (from masters.db): Quest support, Resource accrual, Special strengthening, Resistance and Athleticism-related.
- **Source:** **Collab** is every decal with a letter in its book number (B, D, F, G, K, L00, M, N, W), **Purchase** is L01 and L02 (the two Ultimate Fighter decals), and Any source is everything.
- **Sort:** Rarest first, Most common first, A to Z, Category, or Book number (the main book first, then each letter series).
- **Apply to all shown** sets every decal in the list to the number beside it (0 to 99). The button shows how many it will change and asks before changing 20 or more. PS-only decals that are hidden are never added. **Max all** still sets every offered decal to 99.

Filters only change what the list shows; nothing in the save changes until you edit a count. Your choices are kept while you move between tabs and reset when you load another save.

### Stews

Stew results are pre-rolled and stored in the save as a queue, and the game pulls from the end of that list. Changing odds in masters.db does nothing until the queue runs out. This tab edits the queue itself, so a change applies on your very next stew. It's a browser version of `tools/stew_luck_rarity.py`.

**Rebalance (pity).** The game keeps no pity counter, so the pity is built into the order of the queue. Pick a preset (Gentle, Standard, Generous) or set your own: a good pull (rarity 4+ by default) at least every N pulls, a top pull (rarity 5) at least every N pulls, a NEW decal at least every N pulls, and the same decal never twice within N pulls. 0 turns a rule off. It reorders the pulls you already have first and only swaps one in, drawn from the game's odds, when nothing is left to move. A tick box, on by default, makes every swap-in prefer a decal you don't own. A live preview shows how many good and top pulls the queue holds and the longest wait for each, before and after, and the button applies exactly that result. The queue length does not change, and Undo all stew changes restores the original. If you already own every decal, the NEW rule is skipped.

### Dates

Moving the PC clock forward and back, or past January 2038, leaves bad timestamps that can crash the game. The Dates tab compares every date with your PC clock (or a time you choose). It flags the bad ones and can set them to the reference time. Only the flagged dates change. Future login-bonus days are removed rather than duplicated, and expiry timers are only changed if they overflow.

### Layouts

A layout is a saved loadout: the 6 weapon quick slots (and which one is in hand), head, body and legs armor, and decals. The library is kept in your browser, so the same layouts work with any save, and you can export and import it as a `.json` file to move or share it. The exported file is laid out to read: each gear piece on its own line with its in-game name and +level, empty slots labelled, decal names listed, and notes (fields starting with `_`) explaining each part. Make one from scratch, or save a fighter's current loadout as a layout.

To apply one, pick a fighter and where the pieces come from, separately for gear and for decals: **stock** (the fighter's Death Bag, then the Storage Box; the decal stock for decals), **create** (a new copy, with full durability and ammo for gear, and not taken from the decal stock), or stock first and create only what's missing. The usual equipment rules still apply, including stat requirements counted with the layout's decals, and anything that fails is skipped with the reason. Press **Preview** to see every change before it happens and **Undo** to put the fighter, Storage Box and decal stock back. Replacing decals loses normal decals that come off (premium ones go back to stock), so you're asked first.

## Safety

- Everything runs locally in the browser, with no network requests: [sql.js](https://sql.js.org/), the library that reads masters.db, is built into the page. It works offline and from disk.
- Edits apply only when you download. The file you loaded isn't touched.
- Download history and the remembered masters.db stay in your browser on your computer.
- Loading a save and downloading it without edits keeps the data as the game wrote it. The only difference is number formatting (for example `52.0` becomes `52`), which the game reads the same way.
- Keep backups anyway.
- [What's been confirmed in the game](docs/in-game-status.md) lists which features someone has checked in the game, and which haven't been tried yet.

## Hosting (GitHub Pages)

This repo is a plain static site: `index.html` at the root, plus `.nojekyll`.

1. Push to `main` on GitHub.
2. In the repo, go to **Settings → Pages → Build and deployment**. Set Source to **Deploy from a branch**, the branch to **main**, and the folder to **/ (root)**.
3. After a minute or so the site is live at `https://oberlinx.github.io/let-it-die-save-editor/`.

## Repo layout

```
index.html                 the editor (single file, BUILT from src/ - don't edit it directly)
src/                       the editor's source, split into small files (see src/README.md)
build.js                   stitches src/ back into index.html
docs/                      guides (moving a PlayStation save to Steam) and what's confirmed in the game
.github/workflows/         checks on every push that index.html matches src/
run-tests.cmd              double-click to run every test (see Testing below)
tools/run-tests.js         the test runner; tools/lib/ holds its pieces and the edit and tab scenarios
tools/roundtrip-test.js    the load-and-download round-trip test on its own
tools/stew_luck_rarity.py  original command-line stew tool (reference)
test-reports/              the test runner's reports (latest.md and dated copies)
CONTRIBUTING.md, SECURITY.md, CODE_OF_CONDUCT.md  project policies
README.md                  this file
LICENSE                    GPL-3.0 licence
.nojekyll                  serve files as-is on GitHub Pages
.gitignore                 keeps saves and masters.db out of git
.gitattributes             line-ending settings
```

`.gitignore` blocks `.sav`, `.db` and save `.json` files. Don't commit your save or the game's masters.db.

## Changing the editor

The page people use is the single file `index.html`, but it is built from the pieces in `src/` so the code is easier to read and edit. To make a change:

1. Edit the right file in `src/` (`src/README.md` lists what each file holds).
2. Run `node build.js` (needs [Node.js](https://nodejs.org/)). This rewrites `index.html`.
3. Commit both the `src/` change and the new `index.html`.

`node build.js --check` tells you whether `index.html` is up to date, and GitHub runs the same check on every push.

## Testing

Double-click `run-tests.cmd`, or run `node tools/run-tests.js`. It runs the build check, the damage, R&D and Level known research checks, a no-edit round trip on each of your saves, the Save check on each, a set of edit tests (floor move, boss floor lock, End the run, Max everything, every Save check fix, Clone) and one edit on each tab (including the carried Kill Coins, SPLithium and Bloodnium and the store refill on the Current Run tab) made in a hidden Edge or Chrome, then writes `test-reports/latest.md` for you to read or share. Your saves are only read, never changed. The tests prove the editor writes saves it can read back and check; they can't prove the game accepts them, which is what [docs/in-game-status.md](docs/in-game-status.md) tracks. [src/README.md](src/README.md#tests) has the details.
