# Deposits 1: the by-laws' step "Deposits and savings"

**Goal:** an institution states what its by-laws say about deposits and savings, and a new version never drops what was stated about them.

**Spec:** `docs/superpowers/specs/2026-12-30-deposits-module-design.md`, board 1.1. Platform `BylawParameterCatalog.kt` at `11aabf6e`.

## Decisions

- The form did not know the six by-laws, so a version proposed from one that states them lost them. It now carries them.
- All six are optional. An empty one is not sent, reads "Not stated" and says what the platform then does. For what yearly interest is worked
  out on there is no fallback: interest can't be declared without it, and the field says so.
- The notice of a large withdrawal is an amount and a number of days, stated together or not at all. The empty half is named, and putting
  either half right clears it.
- A fifth step: Membership (5), Shares and dividends (6), Payments (6), Deposits and savings (6), Review.

## Tasks

- [x] Contract, form rules, labels, and their tests.
- [x] The wizard's step and its tests.
- [x] The record's "Deposits and savings" card.
- [x] The fake API's six keys, the scenario's approved version, and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Clearing one half of the notice clears the error on the other.
- An amount of 0 is sent, and means that every withdrawal needs notice; an empty one is not sent.
- A version of an older platform, without the six keys, still reads.
