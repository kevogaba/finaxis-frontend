# Reference exchange rates: Implementation Plan (4a)

**Goal:** One person proposes the day's or the month-end rates, and another approves them, without leaving the Accounting workspace.

**Spec:** [`2026-12-23-accounting-gap-review.md`](../specs/2026-12-23-accounting-gap-review.md). Contract: [`2026-12-23-accounting-completion-contract.md`](../specs/2026-12-23-accounting-completion-contract.md), section 3.

## Global Constraints

- The index's constraints apply.
- A rate is a decimal string and always shows its direction: `129.5 KES per 1 USD`.
- Every route is checked tenant-wide: `canTenantWide` for the view, `canAllTenantWide(withViews(...))` for the rest.
- Never say which rate of a refused batch was wrong. The platform doesn't tell us.

## Tasks

1. **Contract, query and rules** (`modules/accounting/exchange-rates`): the wire schema, the URL filters, who may decide, the two-person reasons and the correction's wording.
2. **List** (`/accounting/exchange-rates`): currency, type, status and date range in the URL; paging; the navigation entry.
3. **Propose** (`/accounting/exchange-rates/new`): 1 to 100 rows in one form with one idempotency key. Repeated rows are caught before sending. A date after the business date warns and doesn't block. A correction arrives with its currency, type and date filled in.
4. **Record** (`/accounting/exchange-rates/[rateId]`): details and decisions. The approve dialog reads the rate in force and says that it will be replaced.
5. **Approvals:** the five newest pending rates, with a link to the filtered list when there are more. The preview is the nineteenth exception named in `AGENTS.md`.
6. **Journals:** the two rate refusals say what to do next, and point to Exchange rates only for people who can open it. A refusal about lines now shows in the submit and approve dialogs, which used to drop it.
7. **Fake API and tests:** `e2e/fake-api/routes/exchange-rates.mts`, five scenarios, a fake-API spec and a browser spec.

## Review Focus

1. Approving a correction names the rate it replaces, and that rate becomes Superseded.
2. A refused batch keeps everything that was typed and says that nothing was proposed.
3. The proposer sees Approve and Reject disabled with the reason, and can still withdraw.
4. Someone without the view permission has no navigation entry and gets no link from a journal refusal.
