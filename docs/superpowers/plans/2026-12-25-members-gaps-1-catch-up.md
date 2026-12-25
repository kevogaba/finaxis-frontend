# Members G1: third platform catch-up

**Goal:** the screens already built use what the platform now answers at `a3dd670`, and the gaps are rechecked.

**Architecture:** the wire schemas read more, three workarounds go, and two filters are added. No new page.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md`. Platform source at `a3dd670`: `MemberApiDtos.kt`,
`MemberQueryService.kt`, `MemberAuditActions.kt`, `TenantSettingCatalog.kt`, `V88`, `V91`.

## Decisions

- **Author (MG-2):** `created_by` against the profile's `user_id`. The identifiers are read only where they are shown, and the
  "we couldn't check" state goes with the read that caused it.
- **Branch (MG-10):** `home_branch_name` from the row, the search and the record. The branch index stays for the Branch filter.
- **Filters (MG-5):** Type on the Register and the drafts, and "Started by: Anyone, Me" on the drafts for whoever may start one.
  A draft says when it was started. The signatory search asks for individuals, so no page of it comes up empty.
- **Vocabulary:** 147 permissions (`member_change.approve`, `notification_default_template.manage`), 18 audit actions.
- **Settings:** the notice of a changed phone number is a switch, on by default. `member_fee_mapping_set_id` is shown, not edited: it
  is an id, and gets a picker of approved mapping sets with the entrance fee (chunk 16).
- **Left alone:** ADR 0065 gives every active member the sign-in codes. No screen depends on their absence, so nothing changes.

## Tasks

- [x] Contracts and queries with their tests; the fake API's rows, filters and record.
- [x] `draftEditBlock` by author; `editBlockFor` for the pages; the workarounds dropped.
- [x] Permissions, audit names, settings.
- [x] `docs/backend-member-gaps.md`, the API contract, the plan index.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Somebody else's draft must stay closed, also when the platform names no author.
- An address that narrows to "Me" for a reader who starts nothing must not show an empty list with no filter to clear.
