# Deposits 7: moving savings

**Goal:** staff move a member's savings into another account, or pay what the member owes with them.

**Spec:** `docs/superpowers/specs/2026-12-30-deposits-module-design.md`. Platform #589 (transfers and contributions) and #597 (paying what is
owed).

## Decisions

- One choice says where the money goes: the member's other accounts by name and number, and another member's savings only where the law set for the
  institution allows it. Whoever can't read those values is offered it, and the platform decides.
- Money that goes into member deposits doesn't come back, and the form says so once they are chosen.
- Another member's account is found by its number, and whose it is shows before anything moves. Their number is never put in the address.
- Both acts are final. A last question repeats the amount and both sides. The form behind it sends, with its one idempotency key, so asking twice
  never pays twice.
- What stops a withdrawal stops these too, but for the monthly count and the payouts clearing account, which only withdrawals use.
- What the member owes is read with `receipt.record`. Without it the form still works, and says that more than they owe is refused.
- The account's branch must be selected. The member's accounts at other branches are left out for whoever can't post between branches.

## Tasks

- [x] What the three forms share (`savings-page.tsx`), the rules and schemas with their tests.
- [x] Move money, and the search of another member's account.
- [x] Pay what the member owes.
- [x] The fake API's routes and scenarios, and the browser specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- A repeated or doubled submit moves the money once.
- An amount above what may leave the account never reaches the platform.
- The account named in the question is the one that is paid.
