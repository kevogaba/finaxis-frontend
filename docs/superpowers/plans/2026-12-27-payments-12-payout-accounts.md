# Payments 12: where members are paid

**Goal:** a member's bank account or phone number is recorded for payouts, and used only after a second person approves it.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 4. Platform #572 (V116), which is merged.

## Decisions

- An account is added on the member's own record, under Payments, beside the money held for them. Payments gets a section, Paying
  members, which lists every member's accounts, so whoever approves finds what waits.
- An account is never changed. Another one of the same kind replaces it when it is approved, and the page says which one it replaces.
- Numbers are masked everywhere. Whoever decides opens the whole account with a button, because the platform records every opening; the
  page never opens it by itself. It is kept in the page only, never in an address.
- The proposer withdraws and never rejects. They approve only where `require_maker_checker_for_member_payout_accounts` is off.
- Phone numbers go through `PhoneField`, as everywhere.

## Tasks

- [x] Contract, query, rules, form, Server Actions, and their tests.
- [x] The tab's section, the two pages, the list, the setting.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- No whole number reaches a list, an address, a log line or a cache.
- Approve says to compare with the member's papers first.
