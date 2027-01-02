# Loans 13: changing a running loan

**Goal:** a member who repays a loan can have more money, another kind of loan, other payment dates or smaller payments, decided on like any loan.

**Spec:** `docs/superpowers/specs/2026-12-31-lending-module-design.md`, boards of section 6. Platform #615.

## Decisions

- A change is an application of its own kind, asked for from the loan's More actions. The loan says whose it is, so the address names no member.
- More money (a top-up) and another kind of loan (a refinance) are new loans whose payout clears the earlier one. They use the same pages as any loan, and the payout shows what clears the earlier one.
- Other dates and smaller payments keep the loan, its interest and its rules. No money moves: the offer, its paper and the pages say "start", never "pay out".
- Other dates ask for no amount, because it is what is left of the loan. Smaller payments start at what is owed today, and the form asks for a little more, because interest is added every day until they start.
- A late loan is offered only the last two. The law lets nobody in default have another loan, and the platform refuses it at the checks.
- One change of a loan is asked for at a time: the form shows the open one instead.
- Starting needs the permission and the branch of a payout, and asks once more. Whoever approved the change last never starts it. The page compares the payments of now with the new ones.
- The estimate of one payment is left out of the form for a loan that goes on, because the calculator works from today's rules and not from the loan's own.

## Tasks

- [x] The rules of each kind, what it has to cover and the comparison, with their tests.
- [x] The page that asks what the member needs, and the form for each kind.
- [x] The words of applications, offers and the agreement for each kind.
- [x] The page that starts the new payments, and its action.
- [x] The fake API's rules for changes, with their spec.
- [x] The browser specs.

## Review focus

- More is owed on the day than was approved: nothing starts, and the page says to write a new application.
- The loan was repaid since: nothing is left to change, and the page says so.
- Two officers ask for a change at once: the second is refused with the reason.
- The start is pressed twice: one idempotency key, so one new schedule.
