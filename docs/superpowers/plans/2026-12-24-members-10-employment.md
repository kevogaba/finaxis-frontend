# Members 10: a member's employment

**Goal:** show where a member works, and let the author of an application add, edit and remove each employment.

**Architecture:** a tab on the member record (`modules/members/record`) and one small form per employment (`modules/members/applications`), built as the next of kin and nominees are: one entry per page, and the form carries the rest of the set, because the platform replaces it whole.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md` (Employers and employment); `docs/superpowers/specs/2026-12-24-members-api-contract.md`, "A member's employments". Platform at `8161a2e` (platform pull request 775).

## Rules

- **The tab** is there for an individual only, at any status. Everybody but the author of a draft sees a payroll number masked, and the tab says so.
- **Adding** needs `employer.view`, because only the employer list gives the ids (MG-17). Without it the tab says why nobody can be added, and the form's own address does too.
- **The employer** is chosen when an employment is added and never changes after: another employer is another employment. So an edit works without `employer.view`, and for an employer that has closed.
- **The choices** are the active employers, by name, at most 500, saying so when there are more.
- **Four fields**, one form: employer, payroll number, first day, last day. The number goes in capitals without spaces, as the platform keeps it.
- **A refusal names no entry** (MG-8), but only the entry on the page changed, so its fields say what is wrong.
- **Optional.** An application can go without an employment, so it never becomes the main button.

## Tasks

- [ ] Contract, service, `employment-schema.ts`, the two actions, the active employer list, each with its tests.
- [ ] Fake API: `GET` and `PUT .../employments`, seeds, `e2e/fake-api-members.spec.ts`.
- [ ] The tab, the section under "What is needed", the add and edit pages.
- [ ] Browser tests in `e2e/members-employment.spec.ts`, accessibility included.
- [ ] Contract document, plan index, AGENTS.md. `pnpm check`, `pnpm test:e2e`, one commit, screenshots, draft pull request.

## Review focus

- An employment whose employer has closed: its last day can be brought forward, never moved later, and the message says so.
- A retry after a lost answer must repeat the same request, never add the employment twice.
- A payroll number somebody else has: the message names nobody.
- Saving one employment must not change the others.
