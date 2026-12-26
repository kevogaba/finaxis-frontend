# Members G3: a refusal at the entry it names

**Goal:** when the platform refuses one entry of a set, the page says which one (MG-8), at its field or by name.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md`. Platform at `a3dd670`: `MemberIdentifierRules.kt`,
`MemberRelatedPartyRules.kt`, `MemberEmploymentRules.kt`, `MemberSignatoryApplier.kt`.

## Decisions

- `BackendApiError` keeps `violations[0].field` when it is a name or a path: no space, so no sentence and no person. It travels with the
  refusal as `ActionResult.field`. The violation's text is dropped as before.
- **Identity numbers:** each has a field, so the refusal goes to it.
- **Related parties and signatories:** a page shows one person and sends them all. A refusal of the person shown goes to their field.
  One of somebody recorded earlier says who, by name or by role, because this page can't correct it.
- **Employments:** the platform refuses only the added or changed one, or the later of two that overlap, which is the page's own. No change.

## Tasks

- [x] The field through `backend-api.ts`, `problem.ts` and `action-result.ts`.
- [x] The three explanations, the related-party form's workaround dropped.
- [x] The fake API names the entry as the platform does; a scenario with a nominee under 18 and no guardian.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Nothing of a violation but its field may reach the page.
- Somebody else's refusal must not mark the shown person's fields.
