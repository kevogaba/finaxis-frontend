# Loans 12: agreement and payout

**Goal:** the member signs the agreement for the loan they were offered, somebody records it, and somebody else pays the loan out.

**Spec:** `docs/superpowers/specs/2026-12-31-lending-module-design.md`, boards of section 4. Platform `LoanAcceptanceService` and `LoanPayoutService` (#610).

## Decisions

- The application's Offer tab shows what the member agrees to: what they receive, what they pay back, when, and what secures the loan.
- The agreement is printed from the browser with the figures of the offer. It carries the member's number and a line for their name, never the name, and a short code that ties the paper to the offer. The society attaches its own conditions.
- Recording the signing takes the signed paper and a tick that the signature was checked. For a group or a company it also takes who signed, and the mandate says how many that must be.
- A loan is paid into savings, to a bank account, to mobile money or by cheque, never in cash.
- What the payout would do today is the platform's own answer, shown before anybody presses. Paying asks once more.
- Whoever approved the loan last, its borrower, those who sign for them and their relatives never pay it out. The page says so in place of the form.
- A product that allows parts asks how much to pay out now, and the amount is in the address, because the figures are worked out for it.
- Money that came back leaves the loan as if it was never paid, and the application offers Pay out again.

## Tasks

- [x] The contract, the rules, the schemas and the two actions, with their tests.
- [x] The Offer tab and the printed agreement.
- [x] The signing page.
- [x] The payout page.
- [x] The fake API's offer, acceptance, outlook and payouts, with their spec.
- [x] The browser specs.

## Review focus

- The offer lapses while the signed paper is being recorded: the page says so, and nothing is kept.
- The payout is pressed twice: one idempotency key, so the member is paid once.
- The member's standing changed since the approval: the platform checks again and the page explains the refusal.
- A part that leaves less than the charges: the charges are taken whole from the first part.
