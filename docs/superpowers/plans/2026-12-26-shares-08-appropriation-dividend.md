# Shares 8: the dividend amount of an appropriation

**Goal:** the appropriation form states the amount set aside for a dividend, which is what a dividend is declared from.

**Spec:** `docs/superpowers/specs/2026-12-26-shares-module-design.md`. Platform: ADR 0064 S6,
`SurplusAppropriationController.kt` (`dividend`).

## Decisions

- The dividend is a pair of its own, an account and an amount, after the transfers. Both or neither.
- With it the form passes eight fields, so it becomes steps: the year and its surplus; the statutory reserve, the dividend and the narrative; then the other transfers, four to a step.
- The account picker is the transfers' one, moved into `ReserveAccountField` so that both use it.
- Editing a draft keeps its dividend. Before this, saving such a draft dropped the line.
- An appropriation with a live dividend can't be reversed. The platform's refusal is said in words.

## Tasks

- [x] The schema and its tests, the steps and the shared account field.
- [x] The fake API's `dividend` and its account, and the specs.
- [x] `pnpm check`, the browser specs of the pages touched (the full suite on CI), one commit, screenshots.

## Review focus

- An amount without an account, or the reverse, is refused on the missing field.
- A refusal of the platform returns to the step its field is on.
- A draft with several transfers and a dividend opens and saves unchanged.
