# Exchange rate tolerances: Implementation Plan (4b)

**Goal:** One person proposes how far a journal's rate may be from the approved rate, another approves it, and anyone who can see rates understands whether journals are being checked.

**Spec:** [`2026-12-23-accounting-gap-review.md`](../specs/2026-12-23-accounting-gap-review.md). Contract: [`2026-12-23-accounting-completion-contract.md`](../specs/2026-12-23-accounting-completion-contract.md), section 4.

## Global Constraints

- The index's constraints apply, and 4a's.
- A band shows as a percentage and in basis points, computed with decimal strings.
- Never claim that the check is on or off when the approved tolerances couldn't be read.

## Tasks

1. **Contract, query and rules** (`modules/accounting/exchange-rates/tolerance-*.ts`): the wire schema, the status filter, who may decide, and the texts for approving, retiring and the check's state.
2. **List** (`/accounting/exchange-rates/tolerances`): a tab beside the rates, how the check works, the status filter and paging.
3. **Propose** (`.../tolerances/new`): the default or one currency, the band with its live percentage, and the age.
4. **Record** (`.../tolerances/[toleranceId]`): details, approve, reject, withdraw and retire. The approve dialog names the tolerance it replaces.
5. **Approvals:** the five newest pending tolerances, with a link to the rest. With the read of approved tolerances, it is the twentieth exception named in `AGENTS.md`.
6. **Fake API and tests:** `e2e/fake-api/routes/exchange-rate-tolerances.mts`, the check on submitting and approving a journal, six scenarios, a fake-API spec and a browser spec.

## Review Focus

1. Whoever approved the tolerance in force can't approve its replacement or retire it, and sees why.
2. Approving the first default says that it switches the check on; retiring the default says that it switches it off.
3. A currency's own tolerance says that it does nothing without a default.
4. A journal refused by the check points to Exchange rates only for people who can open it.
