# Regulatory packs and versions (read-only) Implementation Plan

**Goal:** Platform staff browse regulatory packs, their versions, a version's parameters and what changed.

**Spec:** platform `docs/api/foundation-api.md`, "Regulatory Packs (Platform, #513)"; decisions in `docs/superpowers/specs/2026-12-22-regulatory-catch-up-decisions.md`.

## Global Constraints

- View: `regulatory_pack.view`, platform organisation only. No mutation in this PR (PR 9 adds the lifecycle).
- Lists are server-paginated (`PAGE_SIZES`, `TablePaginationBar`, `ListToolbar`, URL state), zero-based pages. A version's parameters are returned whole (at most 100), so no paging there; record it in AGENTS.md as a named exception if it needs one.
- Parameter values are JSON: show strings as written, never through `Number`. Render by value type; reuse the labels and formatting the regulatory profile page already uses.
- E2E assertions are scoped to a container. No wall-clock dependence. One commit: `feat(platform): browse regulatory packs`.

## Task 1: list, pack record, version record

- `/platform-admin/regulatory-packs`: pack code, name, market, status; filters market and status. Nav item "Regulatory packs" (check it is not truncated in the sidebar).
- `/platform-admin/regulatory-packs/{packId}`: pack facts and its versions, newest first, status filter: number, status, effective from/to, change summary.
- `/platform-admin/regulatory-packs/{packId}/versions/{versionId}`: facts (including who proposed, submitted, approved as the API gives them), parameters table with key label, value, source citation; "Changes from the previous version" from `/diff` (added/removed/changed, before and after with citations). A first version says every key is new.
- Contracts in `modules/platform-administration/regulatory/pack-contract.ts` (extend; keep the existing picker schema working).
- Fake API: add the reads to `e2e/fake-api/routes/regulatory-packs.mts`, mirroring shapes, filters, order, errors (`regulatory.pack_not_found`, `regulatory.pack_version_not_found`, `platform_context_required`), with versions in DRAFT, PENDING_APPROVAL, APPROVED and SUPERSEDED.
- Tests: unit, component, fake-API, e2e with axe; README entry.
