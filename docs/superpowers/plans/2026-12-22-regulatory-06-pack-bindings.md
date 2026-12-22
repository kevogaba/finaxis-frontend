# Institution regulatory pack changes: implementation plan

**Goal:** platform staff see an institution's pack history, request a pack for it, and a second
person approves or rejects.

**Spec:** the platform's `docs/api/foundation-api.md`, "Tenant Regulatory Bindings (Platform,
#513)" (binding: routes, codes). This plan is the design.

## Design

- A "Regulatory pack" tab on the institution record (`(record)/regulatory-pack`), shown with
  `regulatory_pack.view`, not for the platform organisation.
- Server-paginated binding history, newest request first: pack code and name, status, from, to,
  requested by and when, decided by and when, rejection reason.
- Request (`regulatory_binding.request`), only while the institution is ACTIVE or SUSPENDED: pick
  from the country's ACTIVE packs (existing `listCountryPacks`). No binding in force: send no
  `effective_from`. Bound: `effective_from` required, after the institution's business date (leave
  the check to the platform if the record has no business date, and map the error to the field).
- On the PENDING_APPROVAL row: Approve (confirm) and Reject (reason 1-500 code points), with
  `regulatory_binding.approve`; disabled with a reason for the requester. No withdraw route: say
  that a second person must reject a mistake.
- Each `regulatory.binding_*` code gets its own safe message in `lib/api/problem.ts` (several
  exist from slice 1).
- Permission pairs: both mutations require `regulatory_pack.view`. Fake catalogue: add
  `regulatory_binding.request` and `.approve` (platform only).

## Task 1 (the whole PR)

Contract, service, actions, tab, fake routes mirroring status codes and check order, unit,
component and e2e tests with axe, README line.
