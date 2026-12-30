# Payments 10: undoing a receipt

**Goal:** a receipt recorded by mistake is undone, with everything it paid, by two people.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 3. Platform #573 (V117), which is merged, and the
`receipt_id` filter of `GET /receipt-reversals`, which must be deployed first.

## Decisions

- A request has no page of its own. It is asked for, shown and decided on the receipt's page, where what would be taken back is in view.
- Receipts has a third tab, Undo requests, so whoever decides finds what waits.
- Whoever recorded the receipt never approves, whatever the institution's setting, because the ledger refuses it. Whoever asked approves
  only where `require_maker_checker_for_receipt_reversals` is off, and never rejects their own request.
- Cash is undone only while the till that took it is open. The page reads that where the reader views tills; the platform decides.
- Money that a bank statement shows stays with the institution as unidentified money. The dialog says so before it is approved, and the
  result says which of the two happened.

## Tasks

- [x] Contract, query, rules, services, Server Actions, and their tests.
- [x] The receipt's page, the tab, the setting.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Approve is never offered to who recorded the receipt.
- A teller is told not to give cash back before the approval.
