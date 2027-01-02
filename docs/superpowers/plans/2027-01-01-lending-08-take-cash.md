# Loans 8: taking a member's money for a loan

**Goal:** a teller takes money for a loan, repays it early when the member asks, and tells them what that changes before taking it.

**Spec:** `docs/superpowers/specs/2026-12-31-lending-module-design.md`, boards 5.6 and 5.7. Needs the platform's
`GET /loans/{id}/repayment-outlook`: deploy it first. A running loan is already something a payment can go to (platform #611).

## Decisions

- The by-laws decide first, as for any payment. What is left over may repay a loan early, but only when the teller says so, because the
  member has to ask for it.
- What the repayment changes is the platform's own answer, in words: how much sooner the loan ends, or what the payments become.
- A teller who may not view loans takes the money all the same and sees no such words.
- "Take cash for it" on the page that says what clears a loan gives the whole payment to that loan.
- The same split serves money that arrived in an account.

## Tasks

- [x] The outlook, its words and the read-only Server Action, with their tests.
- [x] The split: the offer, the words beneath it, and a payment that is for one loan.
- [x] The fake API's outlook and loans among what a member can pay, and the browser specs.

## Review focus

- An early repayment is never more than clears the loan.
- An answer for an amount that was typed over is never shown.
- What the browser sends is checked before it goes into an address.
