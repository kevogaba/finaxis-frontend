# Business calendar: implementation plan

**Goal:** a tenant sees its market's holidays and manages its own and its branches' closures, with
a second person deciding.

**Spec:** the platform's `docs/api/foundation-api.md`, "Business Calendar (#507)" (binding: routes,
bodies, codes, scope rules), tenant routes only. Platform holidays are a later PR. This plan is the
design.

## Design

- `/admin/business-calendar`, "Business calendar" after "Business date",
  `requiresAny: ['business_calendar.view']`, **not** `tenantWide` (the read is target-aware: a
  branch-scoped holder sees its branches' and tenant-wide closures; say so with a scoped note, and
  never show their count as the institution's).
- Two URL-state tabs: Closures (default) and Holidays. Both server-paginated, with `from`/`to`
  filters; closures also status and branch. Holidays: date, name, source citation, read only.
  Closures: date, scope (branch name or "Whole institution"), reason, status, proposed by.
- Dates are `dd-MM-yyyy` on the wire.
- Record at `/admin/business-calendar/closures/[closureId]`: all fields and actions. An unknown or
  invisible closure is the platform's unnamed 403.
- Actions: Propose (`/admin/business-calendar/closures/new`: scope, date after the business date,
  reason 1-500 code points); on PENDING, Approve and Reject (approver, not the proposer) and
  Withdraw (proposer); on APPROVED before its date, Cancel with a reason (approver, not the
  proposer). Blocked actions stay visible, disabled, with their reason. Gate branch closures with
  `canActOnBranch`, tenant-wide ones tenant-wide.
- Each `lifecycle.business_calendar_*` code gets its own safe message in `lib/api/problem.ts`.

## Tasks

### Task 1: read (both tabs and the closure record)

Contract, service, rules under `modules/administration/business-calendar`; pages; navigation;
permission pairs and fake catalogue codes `business_calendar.view/propose/approve` (platform V62);
fake GET routes mirroring scope rules; e2e with accessibility; AGENTS.md if a picker needs an
exception.

### Task 2: act

Server Actions, propose form, record actions, fake POST routes with the platform's status codes and
check order, e2e.
