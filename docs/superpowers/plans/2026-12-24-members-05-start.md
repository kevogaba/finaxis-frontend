# Members 05: start an application, and fill in the person and their addresses

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a holder of `member.capture` starts an application with a name and a home branch, finds it again under Applications, and completes the person's details and addresses over as many visits as it takes.

**Architecture:** `POST /members` from a short form at `/members/applications/new`; `/members/applications` lists the drafts through the Register's own list; `/members/[memberId]/edit/name`, `/edit/personal` and `/edit/addresses` are pages over the one `PUT /members/{id}`, whose Server Action reads the member again and sends back what it did not change.

**Tech stack:** Next.js 16 App Router, React Hook Form with zod, MUI v9, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md` ("Applications", "Start an application", "The record", "Edit pages", "Errors"). Platform source at `647a9e9`: `MemberDraftService`, `MemberDraftLock`, `MemberDraftRules`, `MemberApiDtos`.

## Global constraints

- A name is at most 100 characters and the names joined at most 200; a blank optional value is left out, never sent as `""`.
- One home branch, ACTIVE, where the writer holds `member.capture` and `member.view`; the route also checks `member.capture` in the selected context.
- Only the draft's author changes it (`masked === false` on its identifiers, MG-2). Edit actions are left out for everyone else, and an edit page opened by address says why it can't be used.
- Every write carries the form's one idempotency key and, for an amend, the `row_version` the page was opened on.
- Forms are one left-aligned column, 640 px, and hold their unsaved changes. At most 8 fields in a form or a step: more are steps, and each step is then edited on its own (owner decision, 2026-12-24).
- No name, date or number in a URL, a title or a log line.
- One commit: `feat(members): start an application and fill in who it is for`.

## Review focus

- Saving one section must never drop the other's values, nor a value this form does not know (a gender the platform adds later). Tasks 2 and 3.
- A save on a page opened before another tab saved: "changed since you opened it", with a reload, and nothing typed is lost before the person chooses. Task 3.
- A retry after a lost answer must replay, not say "changed": the body has to be the same as the first time. Task 2.
- A holder of `member.capture` at one branch, with All branches selected: the platform's route check refuses, so no button, and the start page says to choose the branch. Task 3.
- A date of birth is judged by the platform's own day (UTC), so a date it would refuse is refused at its field. Task 2.
- A date typed halfway, which the browser reports as none, must not clear the stored one. Task 3.

### Task 1: the contract and the fake API

**Files:** the API contract document; `e2e/fake-api/routes/members.mts`, `scenarios.mts`, `e2e/fake-api-members.spec.ts`.

- [ ] Failing specs, then the routes: `POST /members` answers 201 `{id, status, row_version}` and the draft is read back whole; `PUT` replaces, clears what is left out and moves `row_version`; the refusals in the platform's order (`forbidden`, `member.member_type_not_supported`, `member.home_branch_not_active`, `member.duplicate_address_type`, `member.display_name_too_long`, `member.language_not_supported`; then `resource_not_found`, `member.not_author`, `member.not_draft`, `member.stale`); a replayed key repeats the answer.

### Task 2: rules, schemas and actions

**Files:** create in `modules/members/applications/`, each with its test: `application-rules.ts`, `application-schemas.ts`, `application-actions.ts`, `draft-failures.ts`.

**Produces:**

```ts
// application-rules.ts
export function captureBranchOptions(
  holder: PermissionHolder,
  index: ReadonlyMap<string, BranchIndexEntry>,
  profileBranches: readonly { id: string; name: string }[],
): BranchOption[];
export function languageOptions(
  profile: { supportedLanguages: readonly string[]; defaultLanguage: string } | null,
  current?: string,
): BranchOption[];
export function mayEditDraft(
  member: { status: string; homeBranchId: string },
  identifiers: { masked: boolean } | null,
  holder: PermissionHolder,
): boolean;
export function draftSections(
  member: MemberRecord,
): { id: 'name' | 'personal' | 'addresses'; label: string; added: boolean; href: string }[];
export function nextSection(sections): string | null; // Addresses never hold it up

// application-schemas.ts
export const startFormSchema;
export const personalFormSchema;
export const addressesFormSchema;
export function personalDefaults(member: MemberRecord): PersonalFormValues;
export function addressesDefaults(member: MemberRecord, country: string): AddressesFormValues;

// application-actions.ts
export async function startApplication(previous, formData): Promise<ActionResult>; // redirects to the record
export async function saveNameAndMembership(previous, formData): Promise<ActionResult>;
export async function savePersonalDetails(previous, formData): Promise<ActionResult>;
export async function saveAddresses(previous, formData): Promise<ActionResult>;
```

### Task 3: the pages and forms

**Files:** create `app/(authenticated)/members/applications/{page,loading}.tsx`, `applications/new/page.tsx`, `[memberId]/edit/{name,personal,addresses,addresses/[kind]}/page.tsx`; `modules/members/applications/components/{use-draft-form.ts, draft-form-parts.tsx, draft-wizard.tsx, edit-addresses-page.tsx, start-application-form.tsx, personal-details-form.tsx, addresses-form.tsx, draft-sections.tsx}`; `modules/members/register/components/member-list.tsx` (the Register's list, shared). Modify the Register page, the record's layout and Overview, `members-navigation.ts`, `route-skeleton.tsx`.

- [ ] A draft's record goes back to Applications, shows "What is needed" and gives its author the next section as the main button.
- [ ] The addresses are filled in the first time in two steps (physical, postal), then edited one at a time from their tab.
- [ ] Each form: required fields named, a server refusal at its field, a stale save with a reload link, Cancel back to the record.

### Task 4: browser tests, words and gates

- [ ] `e2e/members-applications.spec.ts`: start, land on the record, fill personal details, then both addresses in steps, then edit one of them, and find the draft in the list; a person who is not the author; a stale save; a branch-scoped capturer; a reader without the code; axe and 375 px.
- [ ] README tree, index link, `pnpm check`, `pnpm test:e2e`, screenshots, one commit, draft pull request.
