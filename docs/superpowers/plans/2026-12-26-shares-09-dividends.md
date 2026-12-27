# Shares 9: dividends

**Goal:** staff declare a dividend from a surplus, a second person approves it with its cost in front of them, and it is
paid out or reversed.

**Spec:** `docs/superpowers/specs/2026-12-26-shares-module-design.md`, the dividend boards. Platform:
`DividendDeclarationController.kt`, `DividendApprovalController.kt`, ADR 0064 S6, S9, S19 and S21, and the totals read
`GET /dividend-declarations/{id}/totals`, which this page needs.

## Decisions

- One record page for the whole life of a dividend. Before submission it says what is still missing, in words; after it,
  what the dividend costs, who it goes to and who decided it.
- The approver sees the total tax and what members get before approving. Without those figures, or without the tax in the
  regulatory pack, Approve isn't offered and the page says why.
- The regulator's reference is asked for when submitting. The platform says whether the law needs one, so the page
  doesn't guess.
- Whoever approved a dividend never reverses it, whatever the setting says. Its makers approve or reverse it only when
  `require_maker_checker_for_dividends` is off.
- Reverse is left out once anyone was paid.
- What can't leave through savings or cash yet stays owed. The same action then pays what is still owed.
- The figures and the posting are jobs on the platform, so the page follows them while they run.
- One rate for each share product. A blank one earns nothing.

## Tasks

- [x] The contract, the rules, the schemas and their tests.
- [x] The list, the record, its dialogs, the forms and the file route.
- [x] The setting for the second person on the Settings page.
- [x] The fake API's routes, scenarios and specs.
- [x] AGENTS.md, README and SG-10.
- [x] `pnpm check`, the browser specs of the pages touched (the full suite on CI), one commit, screenshots.

## Review focus

- A dividend above what was set aside: the page says by how much, and Submit isn't offered.
- A dividend whose appropriation was reversed has no source: the record still opens.
- An institution with more than seven share products is asked for the rates in steps of eight (`DraftWizard`).
- Someone who can prepare but can't see appropriations: the form says so.
- A payout where nobody can be paid yet: everything stays owed, and the page still says so.
