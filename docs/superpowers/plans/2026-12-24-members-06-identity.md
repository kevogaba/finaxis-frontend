# Members 06: edit identity and contacts

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a draft's author records the applicant's identity numbers and contacts, and changes or removes them until the application is submitted.

**Architecture:** `/members/[memberId]/edit/identity` over `PUT /members/{id}/identifiers`, which replaces the whole set. An individual holds at most one of each type, so each type has a field of its own and a blank field means none: no repeated blocks and no Add button. The page, the form's frame, the action and the refusals are chunk 5's.

**Tech stack:** Next.js 16 App Router, React Hook Form with zod, MUI v9, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md` ("The record", "Edit pages", "Personal data"). Platform source at `647a9e9`: `MemberIdentifierService`, `MemberIdentifierRules`, `MemberIdentifiers.kt`.

## Global constraints

- Five fields and two dates: National ID and its expiry date, Passport and its expiry date, Tax number, Phone, Email. No registration number, which an individual can't hold.
- A stored identifier of a type the form has no field for is sent back unchanged.
- The page says nothing about another member with the same number: the platform does not check until submission, and answers nothing that would tell.
- "Identity and contacts" counts as added once it holds one entry, and the author's main button leads to it after personal details.
- One commit: `feat(members): record an applicant's identity numbers and contacts`.

## Review focus

- A value typed with spaces, hyphens or small letters is accepted, and reads back in its canonical form.
- A phone number of the wrong length for the country: only the platform knows, and its refusal names no field. It has to reach the phone field, and must not when there is no phone number.
- An expiry date left behind when its number is cleared.
- The identifiers' read fails on a draft's Overview: the section must not say "Not started".

### Task 1: the contract and the fake API

- [ ] Failing spec, then `PUT .../identifiers` in `e2e/fake-api/routes/members.mts`: replaces, normalises, keeps unchanged rows, and refuses in the platform's order.

### Task 2: schema and action

**Files:** create `modules/members/applications/identity-schema.ts` (`identityFormSchema`, `identityDefaults`, `identityWire`) and its test; add `saveIdentity` to `application-actions.ts`; `draftSections(member, identifiers)` gains `state: 'added' | 'not-started' | 'unknown'`.

### Task 3: the page

- [ ] `components/identity-form.tsx`, `[memberId]/edit/identity/page.tsx`, the section in "What is needed", the record's main button.

### Task 4: browser tests, words and gates

- [ ] Extend `e2e/members-applications.spec.ts`: the start-to-finish test records a number and a phone; a refused phone number; the edit page in the axe and 375 px matrix.
- [ ] Index link, `pnpm check`, `pnpm test:e2e`, screenshots, one commit, draft pull request.
