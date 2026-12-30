# Payments 1: the by-laws' step "Payments"

**Goal:** an institution states how a member's payment is used, and a new version never drops what was stated about it.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, boards 1.1 and 1.6. Platform `BylawParameterCatalog.kt`: the
order and the leftover money at `c7e4902e` (#569); the fee for a returned cheque comes with #580, not merged yet.

## Decisions

- The form did not know the three payment by-laws, so a version proposed from one that states them lost them. It now carries them.
- The order is four fields, one for each place, because the platform takes each kind exactly once. It is the whole order or none: a gap or
  a repeat is named on its own field.
- The three are optional. An empty one is not sent, reads "Not stated" and says what the platform then does.
- A fourth step: Membership (5), Shares and dividends (6), Payments (6), Review.
- Until #580 is deployed the platform refuses the cheque fee as an unknown by-law. The field is optional, so nothing else is held back.

## Tasks

- [x] Contract, form rules, labels, and their tests.
- [x] The wizard's step and its tests.
- [x] The record's "Payments" card.
- [x] The fake API's three keys, the scenario's approved version, and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Putting one place right clears the error on another.
- A fee of 0 is sent; an empty one is not.
- A version of an older platform, without the three keys, still reads.
