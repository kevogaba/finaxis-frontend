# Members 07: edit next of kin, nominees and beneficiaries

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a draft's author records who the applicant's next of kin, nominees and beneficiaries are, and sees what is still missing before the application can be submitted.

**Architecture:** next of kin, nominees and beneficiaries each have their own card on the tab and their own form, one person per page (owner decision, 2026-12-24): `/members/[memberId]/edit/related-parties/[kind]/new` and `/[kind]/[partyId]`, over `PUT /members/{id}/related-parties`, which replaces everybody. The form shows one person and sends the rest as they were when the page was opened, so a retry repeats its request exactly. A nominee has nine fields, so two steps when added (who they are; share and contact) and two small pages when edited. The page, the form's frame, the action and the refusals are chunk 5's.

**Tech stack:** Next.js 16 App Router, React Hook Form with zod, MUI v9, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md` ("The record", "Edit pages", "Personal data"). Platform source at `647a9e9`: `MemberRelatedPartyService`, `MemberRelatedPartyRules`, `MemberRelatedParties.kt`, `MemberRelatedPartyApiDtos.kt`.

## Global constraints

- At most 20 people in all. A nominee needs a share, a contact and a date of birth. Everybody may have a contact, a date of birth and a document with its number, and nothing stored is hidden from its form. No form or step has more than 8 fields.
- Shares are decimal text, added with `lib/accounting/money`, never a float. Under 100.00 is saved; over is not.
- A nominee under 18 on the business date needs a guardian's name and contact. The page reads the business date, and uses today in the institution's time zone where it can't.
- A stored person of a kind the form has no section for is sent back unchanged.
- "What is needed" has a row for each kind. Nominees read "To finish" while their shares don't come to 100.00%; nominees and beneficiaries are optional and never hold the main button up until there is a nominee to finish.
- One commit: `feat(members): record an applicant's next of kin, nominees and beneficiaries`.

## Review focus

- The platform finds a child this page took for an adult (its business date is behind today): the guardian fields have to appear, on the step that holds them.
- Removing somebody: the right person goes, a retry repeats the request, and the keyboard's focus is not lost.
- A date typed halfway is refused before the next step, not only on the last.
- Shares such as 33.33 three times, or 0.1 and 0.2: the total is exact.
- A guardian field must not vanish while it is being cleared.

### Task 1: the contract and the fake API

- [ ] Failing spec, then `PUT .../related-parties` in `e2e/fake-api/routes/members.mts`, refusing in the platform's order.

### Task 2: schema and action

**Files:** create `modules/members/applications/related-parties-schema.ts` (`relatedPartiesFormSchema(today, own?)`, `relatedPartiesDefaults`, `relatedPartiesWire`, `kindState`, `shareTotal`, `isMinorOn`) and its test; add `saveRelatedParties` and `removeRelatedParty` to `application-actions.ts`; `draftSections(member, identifiers, parties)` gains `to-finish`.

### Task 3: the page

- [ ] `components/related-party-form.tsx`, `related-party-actions.tsx` (Edit, Edit share, Remove on a row) with their tests, `edit-related-party-page.tsx` and its three routes, the rows in "What is needed", the record's main button.

### Task 4: browser tests, words and gates

- [ ] `e2e/members-applications.spec.ts`: a nominee under 18 saved unfinished, then finished; shares over 100; a part edited, a person removed; the pages in the axe and 375 px matrix.
- [ ] Index link, `pnpm check`, `pnpm test:e2e`, screenshots, one commit, draft pull request.
