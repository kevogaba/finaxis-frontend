# Payments 25: the switch to receipts

**Goal:** an institution sets what its tills and receipts need, and then turns every other way of taking money off, once.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 7, its last part. Platform #583.

## Decisions

- Settings has a Payments tab with the platform's three keys: the payments mapping set, chosen by name; the notes and coins tills
  are counted in; and "Payments through receipts only".
- The switch says before it goes on that it can't be undone. Once on, it has no switch and no reset.
- A refusal says what to put right first: the business date, the mapping set, its Clearing account, or the posting rules of fees and
  shares.
- With the switch on, "Record payment" for shares leads to a page that offers Take cash and Record money received, with the member
  already chosen. Someone who can't read the settings sees the old form, and the platform's refusal tells them where to go.
- An applicant's entrance fee is taken from their own record's Payments tab, because they have no member number to be found by. The
  tab offers Record money received beside Take cash, for members too.
- The record says when an applicant can't be admitted because their fee wasn't received.

## Tasks

- [x] The settings tab, the switch, its refusals and their tests.
- [x] The share payment page, the receive form with a known payer, the applicant's fee.
- [x] The fake API's cut-over and fees from held money, and the specs.
- [x] `pnpm check`, browser tests, one commit, screenshots.

## Review focus

- Nothing offers to turn the switch off.
- No name or number goes into an address.
