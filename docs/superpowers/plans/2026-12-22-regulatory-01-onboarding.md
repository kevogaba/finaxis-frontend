# Regulatory pack at onboarding: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** platform staff can draft, amend, submit and approve an institution with a regulatory pack.

**Architecture:** the tenant contract, rules and actions carry `regulatory_pack_code`; a read-only
Server Action lists one country's packs for the wizard; the record shows the pack.

**Spec:** `docs/superpowers/specs/2026-12-22-regulatory-pack-onboarding-design.md` (binding: its
state, amend and refusal tables).

## Global Constraints

- `AGENTS.md` rules apply: MUI only, Tailwind layout only, no raw colours, no lint/type suppressions,
  `pnpm check` clean; e2e uses only the fake API.
- No country or pack code is hard-coded outside tests and the fake API.
- Never echo backend text in a message.
- Commit after each task (hooks on); the controller squashes to one commit per PR.

## Review Focus

1. Fast country changes: a slow earlier answer must not overwrite the later country's list.
2. A failed or forbidden pack read must never block saving a draft.
3. Amend of a draft whose stored pack is retired must force a replacement.
4. Amend without pack access must not change the country of a draft that has a pack.
5. A server refusal naming the pack must return the wizard to the Institution step.

---

### Task 1: Contract, rules, actions, messages

**Files:** `modules/platform-administration/tenants/{tenant-contract,tenant-rules,tenant-actions}.ts`
and their tests; `lib/api/problem.ts` and its test.

**Produces:** `TenantDetail.regulatoryPackCode: string | null` (wire `regulatory_pack_code`,
`z.string().nullable()`); `TenantDraftValues.regulatoryPackCode: string` (`''` = none, regex
`^$|^[A-Z0-9-]{1,64}$`, trimmed); `blockedTenantActions(actions, tenant, callerId)` where `tenant`
also picks `status` and `regulatoryPackCode`, and blocks `submit` on a `DRAFT` with no pack with
`TENANT_PACK_REQUIRED = 'Add a regulatory pack before submitting.'`.

- [ ] Tests first: create body sends `regulatory_pack_code` only when non-empty; `changedTenantFields`
      includes it only when non-empty and different from stored; amend body likewise;
      `tenantAmendDefaults` maps `null` to `''`; the submit block above (maker block still wins for
      approve/return/reject); each `regulatory.*` code in the spec's refusal table has a `BY_CODE` entry.
- [ ] `explainDraft` adds the field errors of the spec's table (`regulatoryPackCode`, `countryCode`)
      using `explain()`; the message text is the same as `BY_CODE`'s.
- [ ] Implement; `pnpm vitest run modules/platform-administration/tenants lib/api` passes.

### Task 2: Pack read

**Files:** create `modules/platform-administration/regulatory/{pack-contract,pack-service,pack-actions}.ts`
and tests.

**Produces:**

- `regulatoryPackPageSchema` (wire `id, pack_code, market_code, name, status`; page via `pageSchema`).
- `type PackOption = { value: string; label: string }` (label `name (code)`).
- `listCountryPacks(countryCode: string, status?: 'ACTIVE')` (server-only, uses `apiGet`).
- `'use server'` `listPacksForCountry(countryCode: string): Promise<PackLookup>` with
  `type PackLookup = { kind: 'ready'; options: PackOption[]; more: boolean } | { kind: 'forbidden' } | { kind: 'unavailable' }`.
  Validate `^[A-Z]{2}$` (else `unavailable`); request size 100, status ACTIVE; `unstable_rethrow`
  first in the catch; a 403 is `forbidden`, anything else `unavailable`; never `load()`,
  `runServerAction` or a redirect. The platform itself authorises the read.

- [ ] Tests first: URL is `/api/v1/platform/regulatory-packs?market_code=KE&status=ACTIVE&size=100`
      (any query order the query-string helper gives), the three results, an invalid code calls nothing.
- [ ] Implement; tests pass.

### Task 3: Wizard and pages

**Files:** `modules/platform-administration/tenants/components/tenant-draft-wizard.tsx` (+ test; put
the pack field and its loading state in a new `tenant-pack-field.tsx` / hook beside it);
`app/(authenticated)/platform-admin/tenants/new/page.tsx`, `.../[tenantId]/amend/page.tsx`.

**Consumes:** Tasks 1 and 2. **Produces:** `TenantDraftWizard` props `canReadPacks: boolean`,
`initialPacks?: PackLookup` (amend: the stored country's, loaded by the page).

- [ ] Component tests first, one per row of the spec's state table, plus: country change clears the
      pack; returning to the stored country restores it; a stale answer is ignored; a retired stored pack
      (not in the list) shows an error and needs a replacement; without access, a stored pack shows as
      read-only text and Country is read-only; a `regulatoryPackCode` server error lands on step 1.
- [ ] Implement per the spec. `canReadPacks` is `canAll(holder, ['regulatory_pack.view'])`. Call the
      action from the Country change handler (no fetching effect), with a request counter ref and a
      per-country cache; announce loading and results with `role="status"`; Retry button on failure.
      "Required" is a UI schema refinement on top of the existing resolver, never in the server action.
- [ ] `pnpm vitest run modules/platform-administration` passes.

### Task 4: Record

**Files:** `app/(authenticated)/platform-admin/tenants/[tenantId]/(record)/{page,layout}.tsx`,
`tenant-lifecycle-actions` tests if the blocked caption needs them.

- [ ] Overview item `Regulatory pack` after `Country`: when the holder has `regulatory_pack.view`
      and a code is set, `listCountryPacks(country)` without status (through `load()`), showing
      `name (code)`, else the code; unset: `Not set` on `DRAFT`, `No pack in force` otherwise.
- [ ] Layout passes the fields `blockedTenantActions` now needs; Submit shows the disabled caption.
- [ ] `pnpm check` passes.

### Task 5: Fake API, e2e, docs

**Files:** `e2e/fake-api/{catalogue,state,scenarios}.mts`, `e2e/fake-api/routes/platform-tenants.mts`,
a new `routes/regulatory-packs.mts` registered like the others, `e2e/platform-tenants.spec.ts`,
`e2e/fake-api-platform-tenants.spec.ts`, `AGENTS.md`,
`docs/superpowers/specs/2026-09-25-admin-prototype-parity-api-contract.md`.

- [ ] Fake: catalogue gains `regulatory_pack.view` (VIEW, PLATFORM, LOW, module `regulatory`), held
      by the platform super administrator fixtures; pack list route with `market_code`, `status`, paging
      (TZ-TCDC-TIER3A, TZ-TCDC-TIER3B, KE-SASRA-DT, KE-SASRA-NWDT); drafts store and return
      `regulatory_pack_code`; create/amend refuse unknown or other-country packs with the platform's
      codes; submit and approve answer 409 `regulatory.binding_required` without one. Seeded draft and
      pending institutions used by existing specs get a pack.
- [ ] E2E: create with a pack, submit, approve by a second admin; a pack-less draft has Submit
      disabled; the accessibility scan covers the wizard with the pack field.
- [ ] AGENTS.md: record the pack read as a named paging exception and as the one read done through a
      Server Action; add the new wire field and route to the contract doc.
- [ ] `pnpm check` and `pnpm test:e2e` pass.
