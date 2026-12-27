# Payments 11: money held, and the member's Payments tab

**Goal:** what was left over from a member's payments is seen on their record, and pays what they owe.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 3. Platform #573 (V117), which is merged, and
`GET /members/{id}/obligations`, which must be deployed first.

## Decisions

- The member's record has a Payments tab for whoever views receipts: the money held in each branch, and the member's receipts, paginated.
  An applicant has it too, because an entrance fee paid early is held until they are admitted.
- Using the money opens with everything that branch holds and what the by-laws would have it pay. The amount sent is what the parts take
  together, so nobody types an amount, and what pays nothing stays held.
- Where nothing is due the split opens for typing: a member may ask for more shares with it.
- It needs no second person, as the platform has it: nothing leaves the institution, and it can be undone like any receipt.
- Paying the money back to the member comes with the payouts.

## Tasks

- [x] Contract, rules, form, Server Action, and their tests.
- [x] The tab, the page, the fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- No more is sent than is held, or than something takes.
- The member's name and number stay out of addresses and titles.
