# Contributing to Syntyche for Foundry VTT

Bug reports, suggestions and pull requests are welcome. For the rules themselves, use [SyntycheSRD](https://github.com/SkroxiousDM/SyntycheSRD).

## Report a problem

Open an Issue. Say what you did, what you expected and what happened. Include the system's version, Foundry's version and any red error text from the browser console (F12).

## Submit a change

1. **Branch** off an up-to-date `main`, such as `feat/conflict-reinforcements` or `fix/burn-hint`. Keep each pull request to one topic.
2. **Edit.** Don't edit `src/packs/` by hand. `tools/extract.py` writes it from the book.
3. **Test.** Run the tests in the [README](README.md#tests), then try the change in Foundry.
4. **Add a changelog entry** at the top of Unreleased in [`CHANGELOG.md`](CHANGELOG.md), under a heading such as `### Added — Short title (YYYY-MM-DD)`.
5. **Commit.** Sign every commit, and make one commit per changed file.
6. **Open a pull request** into `main`. Say what changed, why, and how you tested it.

**Tests** must pass before a pull request can merge. **Book comparison** only warns. If it fails, the book has changed: run `tools/extract.py` again, in its own pull request.

Merge with **Create a merge commit**.

## Commit messages

Follow [Conventional Commits](https://www.conventionalcommits.org/): `<type>(<optional scope>): <description>`.

Types: `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`, `refactor`, `revert`, `style`, `test`.

| Scope | For |
|---|---|
| `sheet` | Character, adversary and entry sheets |
| `roll` | Rolls, chat cards, Weal and Woe |
| `conflict` | The conflict window |
| `packs` | Compendiums and the rules data |
| `ci` | GitHub Actions workflows |
| `repo` | README, this guide and structure |

## Style

On-screen words and documents follow the [SyntycheSRD style guide](https://github.com/SkroxiousDM/SyntycheSRD/blob/main/STYLE-GUIDE.md): plain language, Canadian English, the true minus sign (−), and the marks in Sōma, Mētis, Psychē, Pneuma and Tychē. Keep the system free of any one setting. Aim to keep text and code files under 28,000 bytes.

## AI editors

Agree the scope first, and settle open design questions one at a time with the maintainer. Show the proposed change and wait for approval before you commit, push or open a pull request.

## Release a version

1. Change `version` in `system.json`, and the version in its `download` link, in a pull request.
2. After the merge, GitHub saves a draft on the Releases page.
3. Check the draft, then select **Publish release**. Foundry offers the update after that.

## Rights in contributions

By opening a pull request, you confirm the contribution is your own work. You license any code under the GPL and the added permission in [`NOTICE.md`](NOTICE.md), and any rules text under CC BY 4.0. You also grant SkroxiousDM the right to use, change and publish it as part of Syntyche and works based on it.
