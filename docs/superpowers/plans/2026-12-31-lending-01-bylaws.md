# Loans 1: the by-laws' step "Loans"

**Goal:** an institution states what its by-laws say about every loan, and a new version never drops what was stated about them.

**Spec:** `docs/superpowers/specs/2026-12-31-lending-module-design.md`, board 1.1. Platform `BylawParameterCatalog.kt` at `55ceec2`.

## Decisions

- The form did not know the four by-laws, so a version proposed from one that states them lost them. It now carries them.
- All four are optional. An empty one is not sent and reads "Not stated (each product decides)", which is what then holds.
- The multiple of the deposits and the percentage of pay are sent as text, as amounts are, so that nothing rounds them. Both are above 0 and
  up to 100, with 6 decimals at most.
- A sixth step: Membership (5), Shares and dividends (6), Payments (6), Deposits and savings (6), Loans (4), Review.

## Tasks

- [x] Contract, form rules, labels, and their tests.
- [x] The wizard's step and its tests.
- [x] The record's "Loans" card.
- [x] The fake API's four keys, the scenario's approved version, and the specs.
- [x] `pnpm check`, the by-laws browser specs, one commit, screenshots.

## Review focus

- `0`, `100.01` and `1,5` are refused in the browser, with words that name the bounds.
- Savings never count towards the multiple, and the field says so.
- A version of an older platform, without the four keys, still reads.
