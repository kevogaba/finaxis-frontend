# Members 08b: second platform catch-up

**Goal:** the screens already built agree with the platform at `8161a2e`, and the gaps are rechecked.

**Architecture:** data and refusals only: the view-pair map, the fake catalogue, two vocabularies, one setting and three refusals. No new page.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md`. Platform source at `8161a2e`: `V84`, `V86`, `V87`, `MemberAuditActions.kt`, `TenantSettingCatalog.kt`, `MemberDraftRules.kt`.

## What changed on the platform

- Eight permissions (145 codes, 144 active): `employer.view`, `.manage`, `.approve`; `member_consent.record`; `data_subject_request.view`, `.manage`, `.approve`; `member_document.view`, a view of its own.
- Nineteen audit actions and four change-history records. A data-subject request is filed under its member.
- The setting `member_exited_retention_years`, a whole number from 7 to 100, with no default.
- `member.member_type_not_supported` is gone. Every kind, an individual included, is checked against the by-laws: 422 `member.member_type_not_allowed`, 409 `member.bylaw_parameter_missing`.
- An erased draft stays a draft, and every save of it is 409 `member.erased` (MG-13).

## Tasks

- [ ] Permissions: `auth/permission-views.ts`, `e2e/fake-api/catalogue.mts`, the pinned totals in `e2e/fake-api-roles.spec.ts`.
- [ ] Vocabularies: `audit-vocabulary.ts`, `configuration-change-query.ts`.
- [ ] Setting: `settings-rules.ts` edits it as the member-number digits are, and shows "10 years".
- [ ] Refusals: `draft-input.ts` names the three; `draftEditBlock` answers `erased`, so the record and every edit page say so and offer nothing.
- [ ] `docs/backend-member-gaps.md`: MG-6, MG-7, MG-11 and MG-12 closed, MG-13 to MG-17 added. The plan index: what is unblocked.
- [ ] `pnpm check`, `pnpm test:e2e`, one commit, draft pull request.

## Review focus

- An employer's proposal, not only its outcome, must read as a proposal in the audit trail: "Proposed employer change", never "Changed employer".
- An erased draft must not say "Only the person who started this application can change it" to anybody.
