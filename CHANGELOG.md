# Changelog

All notable changes to Syntyche for Foundry VTT will be documented here. Dates are ISO 8601 (YYYY-MM-DD).

Entries for versions 0.1.0 to 0.9.0 are in the [SyntycheSRD changelog](https://github.com/SkroxiousDM/SyntycheSRD/blob/main/CHANGELOG.md).

## [Unreleased]

### Added — Spellcraft, an optional module (2026-12-31)

- Version 0.24.0. Spellcraft (Module G) is the second optional module, off at first. Its **Magic Truth** setting says how risky magic is. [Optional modules](docs/optional-modules.md) explains it.
- While it is on, **Spellbook** on the Play tab opens a window for the character's Elements, Arts, Conduits, rotes and prepared spells. **Witch Talent** is a tick there.
- **Cast a spell** asks for the spell, its scope and its dangers, then opens the usual roll with Arcana. It takes 1 Pneuma at the roll, counts the Element as a tag and adds a rote's free die.
- The chat card shows the spell. **Buy an Effect** offers only what its Art allows, and the GM sees the book's examples when stating a backlash.
- In a scripted conflict, **Cast a spell** is beside **Roll**. It warns about a Conduit that isn't ready, and blocks nothing.
- **Take an Advance** offers **Learn a component**, which adds one component and one rote.
- When Pneuma pays for both the spell and its Effort, the roll checks that there is enough for both.
- Corruption, Vow, Debt, Blood Price and Patron Favour aren't included yet. Existing characters keep everything they had.

### Added — Load, gear and notes (2026-12-31)

- Version 0.23.0. The character sheet has two new tabs, Gear and Notes, and its last missing fields. [Load, gear and notes](docs/gear-and-notes.md) explains them.
- The **Gear** tab has the character's load, a list of what they have now, and a box for what they always carry. It adds up the items, armour and shield, and warns you when they are over the load.
- The roll window lists each item, and ticking one counts as a tag. Tags and gear share the limit of two. The chat card names what was used.
- Under a heavy load, each Mētis Effort die costs 1 more, and a Stealth roll shows a reminder about its Difficulty.
- The **Notes** tab has Knowledge Skills, a social circle, contacts, favours, a Focus link and notes. The GM can add the circle or a contact as a Truth.
- The Character tab has the player, the setting and the anchor skill, which is marked on the Play tab. **Shield** is a tick beside the armour.
- Existing characters keep everything they had, and start with a normal load.

### Added — The Oracle, an optional module (2026-12-30)

- Version 0.22.0. The book's optional modules are now switches in the game settings, all off at first. The Oracle (Module I) is the first one. [Optional modules](docs/optional-modules.md) explains it.
- While it is on, **Oracle** on the Weal and Woe tracker lets anyone ask a yes/no question. Choose how likely a yes is, and 2d12 gives the answer to everyone in chat.
- On a player's question, **Invoke** costs their character 1 Tychē Point to reroll both dice or add +2, once, with a reason. The window shows what +2 would do first.
- The asking player writes the "and" or "but" on the card, and the GM can edit it. None of this needs a GM logged in.
- **Save as a Truth** opens the window for a new Truth with the answer filled in, for the GM to finish.

### Added — Advances (2026-12-30)

- Version 0.21.0. **Take an Advance** on the Character tab spends 6 XP on any of the book's 15 options, including removing a Scar. The player and the GM can use it once there are 6 XP.
- The window gives a reason for each option that isn't open and lists what will change. Nothing is saved until **Confirm**, which also posts a chat card for everyone.
- The Character tab has **Advances taken**, a history of Advances, and a **Quick Recovery** box that starts the one in the rest window ticked. Removing a history line changes nothing else.
- Specialisations have their own list, which you can also edit by hand. The roll window names those for the chosen skill beside the Specialisation die.
- Veteran abilities come from the Playbooks in the system's compendiums and those of any module that is turned on. The Abilities tab shows each with its Playbook's name.
- Existing characters start with 0 Advances taken. Type in the right number, because it decides which options are open.

### Added — Tabs on the sheets (2026-12-30)

- Version 0.20.0. The character sheet has four tabs: Play, Harm, Character and Abilities. The name and the character sentence stay above them.
- The Harm tab counts the character's statuses, such as **Harm (2)**, and says **Harm: Dying** while a Dying clock runs.
- The adversary sheet has two tabs, Play and Setup. The short view that players see has none.
- A sheet opens on Play, and stays on the open tab when something on it changes.
- Nothing saved has changed, so existing characters and adversaries need no conversion.

### Added — Beliefs, XP and the Session log (2026-12-30)

- Version 0.19.0. The character sheet has boxes for a World, an Other and a Self Belief, a Goal, an Instinct and XP. It says when there is enough XP for an Advance.
- **End session** on the Weal and Woe tracker asks the book's five questions about everyone who played, in one window for the GM. Confirming adds the XP and posts a chat card.
- The **Session log** journal gets a page for each session, with who played, their XP, the Goals they accomplished and the MVP. An accomplished Goal is then cleared from the sheet.
- The MVP gets 1 extra Tychē Point at their next **New session**, after the reset to Refresh, up to Refresh + 3.
- You still make Advances and subtract their XP by hand.

### Added — Tier 6, Scars and Dying (2026-12-30)

- Version 0.18.0. When a character's harmful status reaches tier 6, the GM gets a private chat card. **Settle** chooses Taken Out or one stopped activity, a Scar, and Dying. Taken Out ticks **Out** in the conflict.
- The character sheet lists Scars, each with a pool and wording that can wait. Tier 6 gives one in each scene, and **End scene** resets that limit. A fourth Scar posts a retirement notice.
- Dying starts a clock with 3 segments, shown to everyone in the Clocks window and on the sheet. In a conflict it moves when an exchange ends, except the one Dying began in. Outside one, the GM clicks **Interval passes**.
- **Further harm** marks an extra segment, and a segment can be undone. The GM confirms the death after the last one.
- **Treat** has **Stabilise (Medicine)** against Hard 18, an ability or item that stabilises, and definitive care. The GM approves the last two. A failure never marks a segment.
- Characters already at tier 6 get no card. Use **Start Dying** or **Add a Scar** on their sheet.

### Added — Conditions and Truths by scene (2026-12-29)

- Version 0.17.0. Each Condition and Truth applies to one or more scenes, or everywhere. Choose with **Where it applies** when you add or edit one. Existing entries apply everywhere.
- New entries start on the scene whose list is open. Region and Campaign Truths start as everywhere.
- The GM's window has a menu for any scene's list, or **All entries**, and each entry says where it applies. Players see only what applies in the active scene, without scene names.
- Roll windows offer only the Conditions that apply in the active scene, and update when it changes.
- A Condition or Truth bought with Power links to the scene that is active when the GM clicks **Apply**. Stacking and Weaken use only the Conditions that apply there.
- With no active scene, only the everywhere entries apply. Deleting a scene keeps its entries, marked **No scene** if they have no other.

### Added — Progress clocks (2026-12-29)

- Version 0.16.0. **Clocks** on the Weal and Woe tracker opens a window of round clocks with 2 to 16 segments. Player clocks are blue, Danger clocks are red and locked clocks are grey. Everyone sees changes straight away, and only the GM can make them.
- New clocks start hidden. The GM shows or hides each one, and can write a note that players never see on screen.
- The GM fills a Danger clock with **Spend 1 Woe** or **Tick free**. Removing a segment that Woe paid for gives the Woe back.
- **Tick a clock** now fills the clock the buyer picks. A player's purchase waits for the GM's **Apply**. One purchase can fill up to 16 segments, instead of 12. A typed name is still only noted.
- Two clocks can race side by side. A clock can also open another: the second stays locked until the first is full and the GM clicks **Open**.
- A chat card appears when a visible clock fills, and when the GM shows or opens a clock.

### Added — Treatment and healing (2026-12-29)

- Version 0.15.0. **Treat** on the character sheet offers a roll, routine care, or an ability or item. A player's routine care and abilities wait for the GM's answer. A successful roll counts as care and can buy Restore.
- Harmful statuses now have a **Kind**: Temporary, Depletion, Injury, Affliction or Not set. Existing statuses tied to a pool become Depletion. Set the others with **Edit**.
- Ordinary treatment, including Restore, lowers an injury by 1 tier, once. It can be treated again after time has healed a tier. Restore no longer lowers Depletion, and takes a discount from a named ability.
- **New day** asks how much time has passed and who rested safely, then heals injuries that have had care. The character sheet shows each injury's progress.
- New day reads Foundry's world clock, which calendar modules can share, and can move it. No calendar module is needed, and moving the calendar never heals anyone by itself.
- Resting now recovers any status marked Depletion, not only one from running dry.
- You still handle tier 6, Scars and other permanent harm yourself.

### Added — Resist and rest (2026-12-29)

- Version 0.14.0. **Resist** on the chat card lowers harm by 2 tiers or a complication by one severity. **Resist harm** on the character sheet does the same for harm the GM imposes by hand. The player picks the pool and sees the cost before paying it.
- The player can spend 1 Tychē Point to Resist harder after seeing the roll. A double 12 costs nothing and can clear a tier 1 status. A cost that empties a pool records the running-dry status at the right tier.
- The character sheet has armour, a note and **Damaged**. Armour is applied during a Resist, and is ticked Damaged when it's used against harm of tier 4 or higher.
- Heavy armour now takes 1 from Mētis Edge for Effort and Resist automatically. If you lowered Mētis Edge on the sheet for heavy armour, put it back.
- **Rest** offers the next of the four rests, rolls, and lets the player split the points. **New day** on the Weal and Woe tracker starts every character's rests again.
- **Accept** now records harm at its full tier. The GM can cancel harm that an ability stops.
- Once a player Resists a complication, that roll can't gain more Power. You still handle healing times, treatment, Scars and tier 6 yourself.

### Added — Buying Effects with Power (2026-12-29)

- Version 0.13.0. **Buy an Effect** on the chat card spends Power on every Effect in the book, inside and outside conflicts. The window shows the price and lists only what the roll can buy.
- A player's Effect holds its Power until the GM clicks **Apply**, **Change** or **Decline**. The GM's own purchases apply at once. Harm to a character waits until its player accepts it, at a lower tier if they Resist.
- Applied Effects update statuses, tags, the scene list and Woe. In a conflict, Impede and Gain Position change the next action's roll, then clear. Disarm suppresses a tag until the conflict ends.
- Adversary rolls now post a full chat card, so the GM can spend their Power too. For a versus rolled from the sheet, the GM types the other side's total first.
- Spending Power on a complication or Weal before buying an Effect gives a warning. A character's suppressed tag can't be used or burned.
- Discover, Extra Feat, stopping an action and clock ticks are only noted. You still work out Resist, recovery and tier 6 yourself.

### Added — Boss phases and reinforcements (2026-12-29)

- Version 0.12.0. **Apply volley** checks whether a boss is Cornered or Desperate, starting the next volley. Players see nothing until the GM clicks **Reveal to players**, which posts a chat card.
- The adversary sheet records which action gets Desperate's +2, and when each Special unlocks. Ticking **Boss side** copies both into the conflict, and you can change them there until setup is finished. Existing adversaries start with both empty.
- Rolls from the conflict window use a Desperate boss's ratings. Using a Special before it unlocks gives a warning before any Woe is spent.
- The GM lists reserves during setup and calls them for Woe. **Next exchange** asks who arrives. **Cancel call** and **Back to setup** give the Woe back.
- You still apply what Specials do by hand, and the party can't call reinforcements. A conflict started in version 0.10.0 or 0.11.0 can carry on, but without phases or reserves.

### Added — Conflict compromise (2026-12-28)

- Version 0.11.0. **Settle** in the conflict window shows how the conflict ended and what the winner owes: None, Minor, Significant or Major. The GM opens it when the conflict is over, and can change the winner or the grade. It also covers concessions and mutual defeat.
- The GM types the agreed terms in three boxes. **Record** saves them to a page in the **Conflict Results** journal, which players can read, and posts a chat card that links to it. Recording again updates the same page.
- Settle gives the guide tier for an injury. You still add injuries to the sheet by hand.
- **End conflict** warns you if the result wasn't recorded, or has changed since.
- Boss phases and reinforcements are still handled by hand. A conflict started in version 0.10.0 can carry on.

### Added — Conflict roll results (2026-12-28)

- Version 0.10.0. After each reveal, roll from the conflict window with **Roll**. It works out versus results, including after an Invoke, and shows both sides' totals.
- **Commit Power** on the chat card sends Power to Disposition after a successful Attack, Feint or Defend. **Apply volley** changes both sides at once, with an Adjust number and a GM-only note for each. The window says who won when a side reaches 0.
- Heavy Hitter and Hit and Run are counted. A boss side loses Disposition from its escorts first. If an escort is cleared before it acts, the GM picks who acts instead or marks the action lost.
- The conflict roll window has boxes for weaknesses, other Power and automatic successes. **Change a die** on the card is for abilities that allow it.
- Injuries, rerolls, boss phases, reinforcements and compromise are still handled by hand. Finish or end a running conflict before you update.

### Changed — Install steps no longer wait for a release (2026-12-28)

- The README no longer says the install link works only once the first release is published. Version 0.9.0 is out, so the link works now.

### Changed — The Foundry system has its own repository (2026-12-28)

- The system moved here from `foundry/syntyche-2d12/` in [SyntycheSRD](https://github.com/SkroxiousDM/SyntycheSRD), starting from version 0.9.0. The system id is still `syntyche-2d12`, so existing worlds keep working.
- Foundry can install and update it from one link, once the first release is published. GitHub prepares each release as a draft.
- `tools/get-book.mjs` downloads the latest book for `tools/extract.py` and the tests in `tools/book-tests/`. Nothing in play changed.
