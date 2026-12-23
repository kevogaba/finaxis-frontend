# Regulatory pack version lifecycle Implementation Plan

**Goal:** Platform staff propose, amend, submit, withdraw, return, reject and approve pack versions.

**Spec:** platform `docs/api/foundation-api.md`, "Regulatory Packs (Platform, #513)"; platform `PackVersionProposalService`, `PackVersionDecisionService`, `PackVersionControls`, `RegulatoryParameterCatalog` and value rules.

## Global Constraints

- Codes: `regulatory_pack.propose` and `regulatory_pack.approve`, each with `regulatory_pack.view` (add to `auth/permission-views.ts`), platform organisation, tenant-wide.
- Server Actions on `runServerAction`; the idempotency key is minted when the form or dialog opens and forwarded; `contextOrganisationId` on every write; reason dialogs use `ReasonDialog`, confirms `ConfirmDialog`.
- Parameter values never pass through `Number`, except an INTEGER checked against `^-?\d{1,15}$`. An untouched row is sent back exactly as it was read.
- Every refusal code in the spec's error table that these routes can return has safe copy in `lib/api/problem.ts`.
- One commit: `feat(platform): propose and approve pack versions`.

## Task 1: who can do what

- Pack page: "Propose a version" when the holder can propose, the pack is ACTIVE and no version is DRAFT or PENDING_APPROVAL; otherwise say why.
- Version page: DRAFT and author: Edit, Submit, Withdraw (reason). PENDING_APPROVAL, holder can approve and is neither author nor submitter: Approve (says the open approved version is replaced), Return (reason), Reject (reason). Author or submitter with approve sees why they cannot decide. Other statuses: nothing. Reason at most 500 code points. Show `status_reason` on the record.

## Task 2: propose and amend form

- `.../regulatory-packs/{packId}/versions/new` and `.../versions/{versionId}/edit` (amend: DRAFT, author, parameters only; date and summary shown read-only).
- Propose prefills from the latest APPROVED version's parameters (no catalogue route exists). Effective date after today, change summary 1-2000 code points.
- Rows: key, value type, value (input by type; check each type's JSON shape in the platform value rules), source citation (platform's maximum). Add and remove rows; 1 to 100; no duplicate keys. A refused key or value shows a form error without raw backend text.
- React Hook Form with zod; works at 100 rows; labelled per row for assistive technology.

## Task 3: fake API and tests

- The seven writes in `e2e/fake-api/routes/regulatory-packs.mts`, per-run state, the platform's check order and codes, fixed dates only.
- Unit, component (wait for a button to be enabled before clicking again), fake-API and e2e tests with axe (scoped queries), README.
