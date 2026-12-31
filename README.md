# Syntyche for Foundry VTT

The core rules of Syntyche as a game system for Foundry Virtual Tabletop v14. In early development: version 0.23.0 has character and adversary sheets, rolls, Effects, Resist, rests, healing, Scars, the Dying clock, Conditions and Truths, progress clocks, a conflict tracker, Advances, and XP with a log of each session. The book's optional modules are switches in the game settings, all off at first. The Oracle is the first: see [Optional modules](docs/optional-modules.md).

The **character sheet** has six tabs, below the name and the character sentence:

- **Play:** pools, Edge, Effort Level, Tychē Points, Refresh, armour, Resist, Treat, Rest and skills
- **Harm:** statuses, the Dying clock and Scars. The tab shows how many statuses there are, or **Harm: Dying** while the clock runs.
- **Character:** player, setting, anchor skill, tags, Specialisations, Beliefs, Goal, Instinct, XP and Advances
- **Abilities:** the character's abilities, and the button that adds more
- **Gear** and **Notes:** load, items, Knowledge Skills, contacts and favours. See [Load, gear and notes](docs/gear-and-notes.md).

The Weal and Woe tracker opens the clocks and the list of Conditions and Truths. Click a skill's name to roll it, then tick the tags, statuses and Conditions that apply. Effort, Weal and Woe dice are paid for you. Buttons on the chat card pay for Help, Invoke, extra Power and complication buyoffs, burn a tag, record a running-dry status, buy Effects with Power, spend Power to reduce a complication, and bank unspent Power as Weal. A GM must be logged in to use those buttons or to change Weal or Woe.

Three of the four compendiums hold the generic Descriptors, Playbooks and core Focuses. Click an entry to read it, or drag it onto a character sheet. A window lists what will change, and asks for a Playbook's two tags and free Edge point. Another entry of the same kind replaces the first. **Add ability** on the sheet lists the character's Playbook and Focus abilities. Set skills, the four extra pool points and Refresh yourself. Abilities don't change rolls. Entries are read-only. PLAYTEST notes are hidden from players, but a player who knows how to read Foundry's data can still find them.

The **Adversary** sheet follows the book's card. On its **Setup** tab, choose a Rank and Role, then press **Fill in from Rank and Role** to set Threat, Shrugs or Bodies, the action ratings and the Role trait. A window lists the changes first, and every number stays editable. The **Play** tab has the rest of the card. Click an action to roll it against a Difficulty or the other side's roll. The GM's Woe pays for bonus dice and Specials. You still count Shrugs and Bodies, and apply traits yourself. Players can't open an adversary until you share it through Foundry's ownership settings. After that they see its name, its Tell and the weaknesses you tick **Known**. The fourth compendium holds the book's eight ready-made adversaries, for the GM only. A player who can read Foundry's data can still find the rest.

**Buy an Effect** appears on the chat card while a successful roll has Power left:

1. **Buy.** Choose the Effect, its target, its name and its tier or rating. The window shows the cost. In a conflict, it lists only what that action can buy. If you have targeted a token, it is already chosen.
2. **Approve.** A player's Effect holds its Power until the GM clicks **Apply**, **Change** or **Decline**. Declining returns the Power, and the player can take it back until then. Effects the GM buys apply at once.
3. **Accept.** An Attack on a character waits for its player, who clicks **Accept** to take it all or **Resist** to lower it first. The GM can do either for them, or cancel the harm if an ability stops it.

Applied Effects update statuses, tags, the scene list and Woe. A status or Condition with the same name stacks on its track. **Tick a clock** fills a clock from the Clocks window, or is noted if you type a name instead. Discover, Extra Feat and stopping an action are only noted on the card, along with anything aimed at someone without a sheet. For a Create discount, or for Weaken in a conflict, name the ability that allows it, and the GM checks it. Restore lowers an injury by 1 tier at most, and can't lower Depletion. If an ability makes it cheaper, type the discount and the ability's name. Applied Effects aren't undone automatically. A status that reaches tier 6 on a character posts the tier 6 card described below. For an adversary, you still work out tier 6 yourself.

**Resist** appears on the chat card for harm to a character and for complications. For harm the GM imposes by hand, use **Resist harm** on the character sheet:

1. **Choose.** Pick the pool. The window gives the book's examples, and shows what the harm drops to. Armour is filled in from the sheet, so turn it off if the harm isn't physical. If a complication gives a status, choose **A status** and describe it.
2. **Roll.** The highest die sets the cost. Nothing is paid yet. Once a Resist starts, no more Power or Woe can be spent on that harm.
3. **Pay.** Pay from the pool, spend 1 Tychē Point to Resist harder, or name an ability that makes it free. The button warns you if the pool will run dry, and at which tier. A double 12 costs nothing and can clear a tier 1 status.

What's left of the harm is recorded after the payment. Armour that is used against harm of tier 4 or higher is ticked **Damaged**. Heavy armour takes 1 from Mētis Edge for Effort and Resist, so enter your normal Edge. The system can't tell which injuries were accepted as a payment, so it only reminds you that those can't be Resisted.

**Rest** on the character sheet offers the next of the four rests. For the first three, it rolls, then asks you to split the points among pools and Depletion statuses. Nothing changes until you confirm, and closing the window keeps the roll. The Fourth rest fills every pool and clears the Depletion statuses you tick.

Each harmful status has a **Kind**: Temporary, Depletion, Injury, Affliction or Not set. Choose it when you record the harm, or click **Edit** later. A status from running dry starts as Depletion.

**Treat** on the healer's character sheet works on the healer, any character a player owns, and any other character whose sheet you can open. Choose the patient, the status and one of three ways:

- **Roll** opens the normal roll window. A success counts as care, and **Buy an Effect** then offers Restore with the patient and status filled in.
- **Routine care** asks the GM, who clicks **Remove 1 tier**, **Care only** or **Needs a roll**.
- **Ability or item** asks the GM to check its text, then click **Apply** or **Don't apply**. The system doesn't count how often an ability is used.

Ordinary treatment lowers an injury by 1 tier, once. The injury is then marked **Treated** until time heals a tier. An injury that has had care is **Ready to heal**. If its cause hasn't stopped, untick that in **Edit**. The GM's own treatment applies at once.

**New day** on the Weal and Woe tracker starts everyone's rests again and heals injuries. The GM chooses one night or a number of full days, and ticks who rested safely. Each tier needs its own time: one night at tier 1, 1 full day at tier 2, 3 at tier 3, and 7 at tiers 4 and 5. Days left over are kept. New harm that raises the tier starts the count again.

New day reads Foundry's world clock, so it works with calendar modules that use that clock, such as [Simple Timekeeping](https://foundryvtt.com/packages/simple-timekeeping). It fills in the time since the last New day, or can move the calendar for you. Moving the calendar never heals anyone by itself, and you don't need a calendar module.

**Tier 6.** When a character's harmful status reaches tier 6, the GM gets a private chat card. **Settle** asks what the status does, whether the character gains a Scar, and whether they're Dying. Nothing changes until the GM confirms. Taken Out ticks **Out** in the conflict window for a character who is in the conflict. A GM must be logged in when the status changes, or no card is posted.

**Scars** have their own list on the character sheet, each with a pool and wording. A Scar without wording shows **Scar to be named** until someone fills it in. Tier 6 gives one Scar in each scene, and **End scene** resets that limit. A fourth Scar posts a notice that the character retires, and locks nothing. An Advance can remove a Scar. If an ability does so, remove it by hand. You still handle other permanent harm yourself.

**Dying** starts a clock with 3 segments, which everyone sees in the Clocks window and on the sheet beside the injury. Only the GM can change it. The clock starts from the tier 6 card, or from **Start Dying** on the sheet:

- **In a conflict,** the clock of each participant marks a segment when an exchange ends, except the one Dying began in.
- **Outside a conflict,** the GM sets an interval and clicks **Interval passes**. This also works for anyone who isn't in the conflict.
- **Further harm** marks one extra segment by hand, and **Undo a segment** takes one back.
- **The last segment** asks the GM to confirm the death. The system never decides that a character dies.
- **Treat** offers **Stabilise (Medicine)** against Hard 18, or an ability or item that stabilises, which the GM approves. A failure never marks a segment. A stable character keeps their segments and stays at tier 6, and the GM can click **Dying again**.
- **Definitive care,** also in Treat, lowers the injury below tier 6 and clears the clock once the GM approves it.

If a status at tier 6 isn't life-threatening, lower it on the sheet by hand. Lowering a mortal injury by hand doesn't clear its clock, so click **Clear** in the Clocks window.

**Conditions and Truths** on the Weal and Woe tracker opens the list for the active scene. Everyone can see it, and only the GM can change it:

- **Show** picks any scene's list, or **All entries**, so the GM can prepare a scene before the players arrive. Players see an entry once the GM activates its scene. This works on screen only: a player who can read Foundry's data can still find prepared entries.
- **Where it applies** links each entry to one or more scenes, or to **Everywhere**. An entry in several scenes is still one entry, so its rating changes in all of them. A new entry starts on the scene whose list is open. Region and Campaign Truths start as everywhere.
- **Rolls** offer only the Conditions that apply in the active scene, whichever scene each person is viewing. An open roll window follows when the GM activates another scene.
- **Buy an Effect** links a new Condition or Truth to the scene that is active when the GM clicks **Apply**. Stacking and Weaken use only the Conditions that apply there.

With no active scene, only the everywhere entries apply, so you can play without maps. Deleting a scene keeps its entries. Any left without a scene are marked **No scene** under All entries. **End scene** doesn't change the list.

**Clocks** on the Weal and Woe tracker opens the progress clocks. Everyone can see the clocks the GM shows, and only the GM can change them:

- **Add a clock.** Give it a name, 2 to 16 segments and a type. The note says what happens when it fills, and only the GM sees it. New clocks start hidden, so click **Show** when the players should see one. Hiding works on screen only: a player who can read Foundry's data can still find a hidden clock and its note.
- **Player clocks** fill when someone buys **Tick a clock**. A player's purchase waits for the GM's **Apply**. Hidden, locked and full clocks can't be bought. The GM can also add a segment by hand.
- **Danger clocks** fill with **Spend 1 Woe**, or with **Tick free** when a failure or another rule advances them. Removing a segment gives back the Woe if Woe paid for it. Power is never given back.
- **Races against** puts two clocks side by side. You decide what it means when one fills first.
- **Opens when full** locks another clock until this one is full and you click **Open**, which also shows it to the players.

A full clock stays until you reset or delete it. Ending a scene or session, a new session and a new day don't change clocks. The Dying clock has its own rules, described above, and Woe and Tick can't fill it.

For a versus rolled from an adversary's sheet, the GM types the other side's total on the card before spending its Power.

**Conflict** on the Weal and Woe tracker opens the conflict window. The GM starts a conflict, types each side's objective, and drags in characters and adversaries. Setup comes first:

- **Party:** the GM picks the leader, and the leader's player clicks **Roll Disposition**. Everyone else ticked **Backing** adds 1. The GM can roll or type the result instead. Heavy armour doesn't lower Edge here.
- **GM's side:** the highest value counts, and everyone else adds 1. The GM ticks relevant power tags and Ambush, and types a value for anyone without a sheet. If that value is left empty, they only add 1. Suppressed tags can't be ticked.
- **Both sides:** the GM ticks Superiority and types any other modifiers, or skips the sum by typing the final total.

**Finish setup** saves both totals, fills in a boss side's shares and opens the scripts. If a side starts at 0, the window shows who won instead. **Back to setup** works until either side locks in a script. Players see the party's sum, but only the GM side's Superiority until setup is finished.

Each side then chooses three actions and who takes them, then locks them in. The window warns about a choice that breaks rotation, but allows it. The GM reveals one volley at a time, and the window shows whether each action is independent, versus or trumped. **Change an action** takes 2 Weal or 3 Woe, and the other side isn't told. Scripts and the GM side's sum are hidden on screen only: someone who can read Foundry's data can still find them.

After each reveal, every action that isn't trumped gets a **Roll** button in the conflict window:

1. **Roll.** Players roll for characters they own, and the GM can roll for anyone. A versus shows its result once both sides roll. Rolls from the sheets don't count towards the volley.
2. **Commit Power.** After a successful Attack, Feint or Defend, click **Commit Power** on the chat card and choose how much goes to Disposition. You can change it until the volley is applied.
3. **Buy Effects.** Power that isn't committed can buy Effects. Impede takes 3 from the other side's next action, and Gain Position gives your side's next action a bonus die. Both are used up by that action, even if it isn't rolled, and the GM can tick or untick them. Disarm suppresses a tag until the conflict ends.
4. **Apply volley.** The GM checks the changes, types any **Adjust** number, and applies both sides at once. At 0 Disposition, the window shows who won.

The roll window also has boxes for weaknesses (characters only), other Power, and a success that needs no dice. **Change a die** on the card is for abilities that allow it. The GM tracks how often these can be used, handles rerolls through Adjust, and adds injuries to the sheet by hand. The window shows both sides' totals to everyone, even if the chat roll was private.

**Boss phases.** On a boss's sheet, choose which action gets Desperate's +2, and edit each Special to choose when it unlocks. Ticking **Boss side** copies those choices into the conflict, where you can change them until setup is finished:

- **Apply volley** checks for Cornered and Desperate. A new phase starts the next volley and never reverses. The GM can tick or untick one to fix a mistake.
- Players see nothing until the GM clicks **Reveal to players**. That posts a chat card, with Last Stand or Fail-safe if the boss has it. Before then, a player who can read Foundry's data can still find it.
- While the boss is Desperate, rolls from the conflict window add the +2 and use its Weak rating for Defend. The sheet's own numbers don't change.
- Using a Special before it unlocks gives a warning first. You still apply what a Special does yourself.

**Reinforcements.** During setup, the GM drags adversaries into the **Reserves** box, one for each copy. **Call** takes the Woe, before the first volley or between volleys. **Next exchange** then asks who arrives. Each arrival adds 1 to current Disposition, or joins a boss side as an escort with a share of 1. Players don't see the list.

When the conflict is over, the GM clicks **Settle**. It can be opened at any time after setup, for a concession or a side that can't carry on:

1. **How it ends.** If the last volley brought a side to 0, the winner is already chosen. Otherwise, choose who won. Everyone then sees the compromise grade, worked out from the winner's starting and remaining Disposition. The GM can change it if an ability says so. A concession, a mutual defeat and a win during setup have no grade.
2. **Terms.** The GM types what the winner achieves, what the loser keeps or gains, and the costs. The window gives the guide tier for an injury, but you add it to the sheet by hand.
3. **Record.** This saves a page in the **Conflict Results** journal, which players can read, and posts a chat card that links to it. Recording again replaces what's on the same page.

**Close Settle** goes back to the conflict. **End conflict** clears the window, and warns you if the result wasn't recorded.

**Beliefs, Goal, Instinct and XP** are on the character sheet. The player and the GM can edit them at any time. The sheet says when there are 6 XP, enough for an Advance.

**Take an Advance** on the Character tab turns on at 6 XP, for the character's player and the GM:

1. **Choose.** The window lists the book's 15 options, with a reason beside each one that isn't open. Playbook and Focus abilities need the entry dragged onto the sheet.
2. **Check.** It shows everything that will change. Nothing is saved until you click **Confirm**.
3. **Confirm.** It takes 6 XP and any Refresh, makes the change, adds 1 to **Advances taken** and posts a chat card. It can't be undone, so fix a mistake on the sheet.

You can edit **Advances taken**, which decides what is open, and removing a history line changes nothing else. **Specialisations** can also be added by hand, and the roll window names those for the skill. Veteran abilities come from the compendiums of the system and its modules, and stay on the Abilities tab until you remove them. **Quick Recovery** starts its box ticked in the rest window.

**End session** on the Weal and Woe tracker is for the GM. One window covers the whole table:

1. **Who played.** Characters with a player start ticked.
2. **Questions.** Answer the book's five questions for each character, with their Playbook trigger, Goal, Beliefs and Instinct beside them. Each yes is 1 XP. The trigger and the Goal can be 2.
3. **MVP.** Choose one character or nobody. The MVP gets 1 extra Tychē Point the next time they're ticked in **New session**, up to Refresh + 3.
4. **Confirm.** Nothing changes before this. It adds the XP, clears each accomplished Goal, and posts a chat card. It can't be undone, so fix a mistake on the sheet.

Each session adds a page to the **Session log** journal, titled with the date on the GM's computer. It lists who played, their XP, the Goals they accomplished and the MVP. Players can read it. Earlier pages are never changed. Confirming twice on one day gives a warning first, then adds a second page. End session doesn't take the Weal for ending a scene, so click **End scene** as well.

## Install it

Install it from inside Foundry:

1. On the setup screen, open **Game Systems** and select **Install System**.
2. Paste this into **Manifest URL**, then select **Install**:

   `https://github.com/SkroxiousDM/SyntycheFoundry/releases/latest/download/system.json`

3. Create a world and choose **Syntyche** as its game system.

If you installed it by hand before, back up your worlds, then install it the same way. Your worlds keep working.

To install a zip by hand, close Foundry and unzip it into `Data/systems` in your Foundry user data folder, so that `Data/systems/syntyche-2d12/system.json` exists. The folder name must stay `syntyche-2d12`.

## Build it yourself

The compendiums aren't stored on GitHub, so a copy of this repository has none until you build them. You need [Node.js](https://nodejs.org) 20 or later. Run this in `tools`:

```sh
npm ci
npm run build
```

This makes the `packs` folder. To make the zip as well, run `sh tools/make-zip.sh` from the main folder on Linux or macOS. It goes in the `build` folder.

## Update the rules data

The compendiums come from the latest book in [SyntycheSRD](https://github.com/SkroxiousDM/SyntycheSRD). To read it again, you need Git and Python 3.9 or later:

```sh
node tools/get-book.mjs
python3 tools/extract.py
```

The first line downloads the book into the `book` folder. The second writes `src/packs/`. Check `src/packs/report.txt` before you commit the result.

## What each file does

| File | Job |
|---|---|
| `LICENSE`, `NOTICE.md` | Say how others may use the system |
| `system.json` | Tells Foundry the system's name, version and files |
| `syntyche.mjs` | Starts the system |
| `module/data-models.mjs` | Lists what is saved for a character |
| `module/item-models.mjs` | Lists what is saved for a Descriptor, Playbook or Focus |
| `module/character-sheet.mjs` | Runs the character sheet window |
| `module/tabs.mjs` | Prepares the tabs on both sheets |
| `module/gear-rules.mjs` | Works out load, what it costs and which gear a roll uses |
| `module/sheet-lists.mjs` | Runs the lists on the Gear and Notes tabs |
| `module/entry-sheet.mjs` | Runs the reading window for an entry |
| `module/drop-rules.mjs` | Works out what an entry changes on the sheet |
| `module/drop.mjs` | Asks for the player's choices, then adds the entry |
| `module/abilities.mjs` | Shows abilities and runs the window for choosing them |
| `module/advance-rules.mjs` | Works out which Advances are open and what each one changes |
| `module/advance.mjs` | Runs the Take an Advance window |
| `module/advance-lists.mjs` | Shows and edits Specialisations and the Advances history |
| `module/adversary-model.mjs` | Lists what is saved for an adversary |
| `module/adversary-sheet.mjs` | Runs the adversary sheet and the short view for players |
| `module/adversary-rules.mjs` | Holds the Rank and Role numbers and the limits on an adversary's dice |
| `module/adversary-fill.mjs` | Runs the Fill in window |
| `module/adversary-roll.mjs` | Rolls an adversary's action, pays its Woe and posts the card |
| `module/specials.mjs` | Adds, edits, removes and uses Specials |
| `module/conflict-rules.mjs` | Works out starting Disposition, shares, interactions, rotation and each change to a conflict |
| `module/volley-rules.mjs` | Works out what a volley's rolls do to Disposition |
| `module/conflict-store.mjs` | Saves the conflict |
| `module/line.mjs` | Makes changes to cards and the conflict wait their turn |
| `module/conflict-rolls.mjs` | Rolls from the conflict window and links each card to its action |
| `module/conflict-volley.mjs` | Prepares what the conflict window shows for the last volley |
| `module/conflict-setup.mjs` | Runs the setup steps and the leader's roll |
| `module/settle-rules.mjs` | Works out how a conflict ends and its compromise grade |
| `module/settle.mjs` | Runs Settle, and makes the journal page and chat card |
| `module/phase-rules.mjs` | Works out when a boss's phases start and what they change |
| `module/phases.mjs` | Shows boss phases and posts the card that reveals one |
| `module/reserve-rules.mjs` | Works out when a reserve can be called and what its arrival adds |
| `module/reserves.mjs` | Shows the reserves, and runs the windows for calls and arrivals |
| `module/conflict.mjs` | Runs the conflict window |
| `module/roll-rules.mjs` | Works out outcomes, Power, costs and limits |
| `module/roll.mjs` | Opens the roll window, pays for bonus dice and posts the roll to chat |
| `module/card-rules.mjs` | Works out which purchases are open after a roll, and what they cost |
| `module/effect-rules.mjs` | Holds the Effects, their prices, and which actions can buy them |
| `module/effects.mjs` | Runs the window for buying an Effect, and applies it |
| `module/card.mjs` | Draws the chat card and runs its buttons |
| `module/resist-rules.mjs` | Works out the cost of a Resist, armour and running dry |
| `module/resist.mjs` | Runs the Resist window and the buttons that pay for it |
| `module/resist-pay.mjs` | Rolls a Resist, takes the payment and records the harm that's left |
| `module/rest-rules.mjs` | Works out what each rest recovers |
| `module/rest.mjs` | Runs the rest windows |
| `module/treatment-rules.mjs` | Works out what treatment and time do to an injury, and reads the time since the last New day |
| `module/dying-rules.mjs` | Has the rules for tier 6, Scars and the Dying clock |
| `module/dying.mjs` | Saves and runs the Dying clock |
| `module/scars.mjs` | Runs the list of Scars |
| `module/tier-six.mjs` | Posts and settles the tier 6 card |
| `module/treat.mjs` | Runs the Treat window, its card and the GM's answer |
| `module/new-day.mjs` | Runs New day |
| `module/shared-totals.mjs` | Saves the party's Weal and the GM's Woe |
| `module/oracle-rules.mjs` | Works out the Oracle's answers |
| `module/oracle.mjs` | Runs the Oracle's switch, window and card |
| `module/tracker.mjs` | Runs the Weal and Woe tracker |
| `module/session-rules.mjs` | Works out XP at the end of a session and Tychē Points at the start |
| `module/session.mjs` | Runs New session and End session |
| `module/journal.mjs` | Adds pages to the Conflict Results and Session log journals |
| `module/track-rules.mjs` | Marks and reduces six-box tracks, and picks which statuses and Conditions count on a roll |
| `module/lists.mjs` | Adds, edits and removes statuses, Conditions and Truths |
| `module/scene-rules.mjs` | Works out which scenes a Condition or Truth applies in |
| `module/scene-list.mjs` | Runs the Conditions and Truths window and saves its entries |
| `module/clock-rules.mjs` | Works out each change to the progress clocks |
| `module/clock-face.mjs` | Draws a round clock |
| `module/clock-store.mjs` | Saves the clocks, posts their chat cards and fills them when someone buys Tick |
| `module/clocks.mjs` | Runs the Clocks window |
| `module/words.mjs` | Looks up on-screen words and writes signed numbers |
| `templates/` | Lays out the sheets, windows and chat cards |
| `styles/syntyche.css` | Styles all of them |
| `lang/` | Holds the words shown on screen, one file for each group of features |
| `packs/` | Holds the built compendiums. It isn't on GitHub |
| `src/packs/`, `tools/` | Generated rules data, scripts and tests. Foundry doesn't load these |

## Licence

The code is licensed under the GNU General Public License, version 3 or later. An added permission lets you use it with Foundry and with separate modules under any licence. The rules text in the compendiums is licensed under CC BY 4.0. [`NOTICE.md`](NOTICE.md) has the exact terms, and [`LICENSE`](LICENSE) has the full GPL.

## Tests

```sh
node --test tools/*.mjs
python3 -m unittest discover -s tools
```

These check the system's files against each other, along with its rules, windows, compendium entries and rules data extractor, without running Foundry.

These compare the system with the latest book. Run `node tools/get-book.mjs` first:

```sh
node --test tools/book-tests/*.mjs
python3 -m unittest discover -s tools/book-tests
```

## History and contributing

Versions 0.1.0 to 0.9.0 were made in SyntycheSRD. Their history is in its [`foundry/syntyche-2d12` folder](https://github.com/SkroxiousDM/SyntycheSRD/tree/2ee4737/foundry/syntyche-2d12). See [CONTRIBUTING.md](CONTRIBUTING.md) to help, and [CHANGELOG.md](CHANGELOG.md) for what has changed since.
