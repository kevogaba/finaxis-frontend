# Payments 26: savings paid out at the till

**Goal:** a teller pays a savings withdrawal in cash from the till that takes deposits, without an approval of the payout itself (owner
decision, 2026-12-27; platform #595, pull request 901).

**What the platform does:** a withdrawal makes a payout with `teller_decides`. In cash it is paid while it is `PENDING`, by the route that
pays any cash payout. Approving it is refused. Above the teller's own limit, or where the teller has no limit, a teller approval is needed.

- `payout-contract.ts` reads `teller_decides`, and takes it as false where the platform is older and doesn't send it.
- `paidByTeller` (`payout-rules.ts`) is the one rule: savings, in cash, still waiting. It removes Approve, lets the till pay, and changes
  the payout's note. A withdrawal by cheque, bank or phone is approved as any other payout.
- The teller's page has a card for savings, beside the approved payouts (PG-22).
- Asking for a withdrawal, and notice of a large one, belong to the savings account's own screens and are not built here.
