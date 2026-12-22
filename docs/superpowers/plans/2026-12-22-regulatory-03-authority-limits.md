# Authority limits: implementation plan

**Goal:** a tenant administrator caps what a role or user may approve or reverse, with a second
person deciding, and an over-limit journal act is explained.

**Spec:** the platform's `docs/api/foundation-api.md`, "Authority Limits (#508)" (binding: routes,
body, codes, self rule), and the catch-up decisions log. This plan is the design.

## Design

- `/admin/authority-limits`, "Authority limits" after "Roles & permissions",
  `requiresAny: ['authority_limit.view']`, `tenantWide: true`. Server-paginated table with status,
  act and subject-type filters in the URL (`ListToolbar`, `TablePaginationBar`): subject (name),
  act ("Approve journals" / "Reverse journals"), limit (`KES 250,000.00` via `lib/accounting`,
  never `Number`), from, to ("Open"), status chip, proposed by.
- Names: the wire carries ids only. Resolve role and user names the way existing admin pages do
  (role index; user lookup), falling back to the id when the reader can't view users or roles.
- Detail at `/admin/authority-limits/[limitId]`: all fields, decision and reason, and the actions.
- Actions on PENDING: Approve and Reject (reason) for `authority_limit.approve`, not the proposer;
  Withdraw for the proposer with `authority_limit.propose`. A blocked action is shown disabled
  with its reason, as branch and tenant records do. Self rule: a subject that is the caller, or a
  role the caller holds, needs `user.assign_self` tenant-wide (`ownAccessBlocked`).
- Propose: `/admin/authority-limits/new` (React Hook Form): subject type, role or user, act, amount
  (decimal string, up to 17 + 6 digits), from, to (optional). Currency is the institution's
  functional currency, shown, never typed. Role and user options are bounded pickers that say
  when there are more (named AGENTS.md exception).
- Refusals: each `iam.authority_limit_*` code gets its own safe message in `lib/api/problem.ts`;
  `accounting.authority_limit_exceeded` on journal approve and reverse reads "This amount is above
  your authority limit." and never states an amount.

## Tasks

### Task 1: read (list and detail)

Contract, service, rules with tests under `modules/administration/authority-limits`; list and
detail pages; navigation; permission pairs (`auth/permission-views.ts`) and fake catalogue codes
`authority_limit.view/propose/approve` (platform V63); fake GET routes and seeded limits; e2e with
accessibility scan; AGENTS.md.

### Task 2: act (propose, decide, journal refusal)

Server Actions (`runServerAction`, forwarded idempotency key), propose form, detail actions, fake
POST routes mirroring every status code the pages can meet, the two journal pages' refusal message
with a fake over-limit scenario, e2e.
