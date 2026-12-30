# Payments 14: payment files

**Goal:** many members are paid at once by one file for a bank or a mobile money service.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 4. Platform #572 (V116), which is merged.

## Decisions

- Paying members gets a tab, Payment files, for whoever may view payouts at every branch, because one file holds payouts of all of them. The
  platform gives a file no number, so the list names each by when it was made and its page by its amount.
- Making a file starts from the account that pays: a bank account pays the payouts by bank, a mobile money float those by mobile money.
  Only accounts in use that have a layout for payment files are offered.
- "Pay everything that waits" leaves the choice to the platform (the longest waiting first, as many as one file holds). Ticking takes up to
  500, across pages. A payout in another file shows why it can't be ticked.
- The platform books each payout in a job after the approval. The page follows it, and offers the file only once every payout is booked.
- The file is made once. It names members and their accounts, so it is downloaded through the application, never shown, and only by who may
  prepare payouts. The platform records each download.
- "All the rest were paid" says so for every payout nobody marked as failed, and its dialog says to mark those first.

## Tasks

- [x] Contract, query, rules, Server Actions, and their tests.
- [x] The tab, choosing payouts, a file's page, the download, the link from a payout.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Nothing suggests that a member was paid before somebody or a statement said so.
- No member's name or account number in an address, a title or a log line.
