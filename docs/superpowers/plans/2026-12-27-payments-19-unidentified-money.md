# Payments 19: unidentified money

**Goal:** a person sees the money that came in with no known owner, and says whose it is. A colleague approves before it moves.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 5. Platform #577 (V119), which is merged.

## Decisions

- Unidentified money is a tab of Receipts, for the same readers. It opens on what waits, the oldest first.
- One form asks "What is it": a member's, an employer's payment for its staff, or something the bank sent back. An employer is a choice
  only for a reader of employers.
- The form states no split: the by-laws decide what a member's money pays, and the rest is held for them. The approver sees what it would
  pay today, where they may record receipts.
- The member is typed by their whole number. Their name shows after submitting, to whoever may view them, and the approver reads it again
  in the confirmation.
- Asking and deciding are on the item's own page. One list of everything that waits for an approver comes with the approvals.

## Tasks

- [x] Contract, query, rules, form, service, Server Actions, and their tests.
- [x] The tab, the record, the link from a receipt, and the menu.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- No name or member number is in an address or a page's title.
- Whoever gave an answer approves it only where the institution turned the second person off.
