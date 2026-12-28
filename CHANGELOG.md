# Changelog

All notable changes to Syntyche for Foundry VTT will be documented here. Dates are ISO 8601 (YYYY-MM-DD).

Entries for versions 0.1.0 to 0.9.0 are in the [SyntycheSRD changelog](https://github.com/SkroxiousDM/SyntycheSRD/blob/main/CHANGELOG.md).

## [Unreleased]

### Changed — Install steps no longer wait for a release (2026-12-28)

- The README no longer says the install link works only once the first release is published. Version 0.9.0 is out, so the link works now.

### Changed — The Foundry system has its own repository (2026-12-28)

- The system moved here from `foundry/syntyche-2d12/` in [SyntycheSRD](https://github.com/SkroxiousDM/SyntycheSRD), starting from version 0.9.0. The system id is still `syntyche-2d12`, so existing worlds keep working.
- Foundry can install and update it from one link, once the first release is published. GitHub prepares each release as a draft.
- `tools/get-book.mjs` downloads the latest book for `tools/extract.py` and the tests in `tools/book-tests/`. Nothing in play changed.
