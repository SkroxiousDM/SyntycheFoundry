# Syntyche Foundry 0.25.0 Spellcraft costs and Patron Favour: approved scope
2027-01-01 · kind: code

## Objective
Build 0.25.0: the rest of Module G (G.8 Corruption, Vow, Debt, Blood Price; G.10 Patron Favour), deferred from 0.24.0. Done when tests pass, the user has tested the zip in Foundry, and merged the pull request.

## Decisions (settled, do not reopen)
- **Scope: all five options.** Module D downtime, Module E favours, a Blessing cap and automatic rulings on tenets, Vows or creditors stay out.
- **Switches: five separate world settings, all off.** Vow requires Corruption. Off hides controls and keeps data.
- **Corruption marking:** the chat card offers Mark Corruption on a backlash not bought off or reduced to none. Nothing is marked until clicked.
- **Corruption tag (3 boxes):** a window records the tag on a Corruption tag line on the Spellbook. Roll window offers it. The +2 Power cap is unchanged; the table rules. GM can edit or remove. It stays after the track clears.
- **6 boxes:** add a Pneuma Scar to the Scars list, then clear the track.
- **Clearing:** New day, when it covers a full week of rest, lists casters with marked boxes with a Clear 1 box tick (GM confirms; one box per full week; leftover days carry over). A GM-only Clear 1 box button on the Spellbook covers downtime. Pledged boxes never clear this way.
- **Vow:** Swear a Vow window (deed, witness, up to 3 boxes; needs at least one marked box) writes the deed into the Goal box and marks boxes pledged. End session makes pledged boxes clear for good when an accomplished Goal is a Vow. Break the Vow (GM-confirmed) re-marks boxes and runs the 6-box Scar check. Release keeps boxes clear. One Vow at a time. Warn when the Goal text of a Vow is changed or cleared by hand.
- **Debt:** casting-window Debt box names the creditor and skips the 1 Pneuma cost; Effort still costs. GM button Record the Debt opens the new-Truth window prefilled; an existing Debt Truth can be picked. Reminder that a creditor never pays for a spell against itself.
- **Blood Price:** casting-window box pays 1 from Soma instead of Pneuma and raises Risky by 1 (max 3). Exclusive with Debt. Applied after Favour's Risk-die removal.
- **Patron Favour storage:** Spellbook Patron section (name, 2-3 tenets, 2-3 domain Elements, patron tag) plus a Holds Favour yes/no with Gain Favour and Lose Favour buttons for owner and GM. No Truth is created. Patron tag offered in rolls.
- **Favour at a cast:** in the domain with Favour held, Risky starts at 0 (GM may still spend 1 Woe for Risky 1). Cast as a Blessing is offered when the Element is in the domain and the scope Difficulty is Hard 18 or lower: uses the existing success-without-dice option, pays Pneuma, no roll or Risk die or backlash, 2 Power plus Element Tag Power, Buy an Effect as normal, Favour ends once the GM confirms. Above Hard 18 only the Risk die removal applies.
- **Faltering:** Falter button (GM and owner) removes Favour and marks Faltered; Gain Favour is disabled. End session prompts the GM to mark an accomplished Goal as amends, which lifts the lock.

## Out of scope
Module D, Module E, Blessing cap, downtime Checks, automatic tenet/Vow/creditor rulings, adversary harm, map areas.

## Delivery (project preferences)
Rules in their own file without Foundry calls, with tests. New words in a new lang file (lang/en.json is near the 28,000 byte limit). Update README.md, CHANGELOG.md, docs/optional-modules.md; system.json to 0.25.0. Branch from up-to-date origin/main. Zip plus numbered Foundry test steps (start with Back up your world first). No commit, push or pull request until the user's test passes and they approve.
