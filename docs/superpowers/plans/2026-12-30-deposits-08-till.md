# Deposits 8: savings at the teller's till

**Goal:** a teller takes a member's savings out and pays the cash in one step, and sees which deposit account the cash they take goes to.

**Spec:** `docs/superpowers/specs/2026-12-30-deposits-module-design.md`. Platform #595 (withdrawals) and #578 (cash at a till).

## Decisions

- One form makes two writes: the withdrawal, then the payment from the open till. The first uses the form's idempotency key and the second one
  derived from it, so a second try finishes the first.
- The till may refuse once the money has left the account, for example above the teller's own limit. The page of that payout then opens, says so,
  and offers "Ask for approval" at once.
- When nobody knows whether the payment went through, the form stays, says to give no cash yet, and asks for another try.
- The till's cash bounds the amount, beside what bounds every withdrawal. A withdrawal that needs notice is refused with the reason.
- Only savings at the till's own branch are offered. Member deposits never are.
- The identity document seen is a reminder on the screen. It is neither sent nor kept.
- Take cash needs no change: it shows the name the platform gives each thing a member can pay. Until the platform names deposit accounts, it says
  "Deposit".

## Tasks

- [x] The rules, the schema and the action, with their tests.
- [x] The page, and its link on My till.
- [x] The payout's page after a refusal.
- [x] The fake API's scenarios and the browser specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- A payment that fails after the withdrawal never makes a second withdrawal.
- No cash is given on an uncertain answer.
- A teller above their limit is never shown the money as paid.
