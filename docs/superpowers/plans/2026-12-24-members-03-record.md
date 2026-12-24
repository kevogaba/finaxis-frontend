# Members 03: a member's record, read only

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a holder of `member.view` opens a member from the Register and reads who they are, how they are identified, and their next of kin, nominees and beneficiaries.

**Architecture:** `/members/[memberId]` is a tabbed record (`RecordHero`, `RecordTabs`, `TabContent`) like a branch's: the layout reads the member once, and each tab reads its own data. Nothing can be changed here yet.

**Tech stack:** Next.js 16 App Router, MUI v9, zod, Vitest, Playwright. Read `node_modules/next/dist/docs/` before writing a route.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md` ("The record", "Personal data"). Platform source at `647a9e9`: `MemberQueryService.get`, `.identifiers`, `MemberRelatedPartyQueryService.relatedParties` and their DTOs.

## Global constraints

- All three reads are target-aware `member.view`. An unknown id is 404 for a tenant-wide reader and 403 for a branch-scoped one, exactly as another branch's member is.
- No name in a document title, URL or log line: the page title is "Member record".
- Masked values are shown as the platform sends them; the page never says that a value is whole.
- One commit: `feat(members): show a member's record`.

## Review focus

- A branch-scoped reader who opens another branch's member sees "You don't have access to this member.", not an error with a reference. Task 3.
- The platform cannot open its protected data (409 `data_keys.unavailable`): the page says so in plain words. Tasks 2 and 3.
- A member with no person (a group, once 776 merges), no address, no identifier or no related party shows a stated empty section, never a blank card. Tasks 3 and 4.
- An enum value the app does not know yet reads in words. Task 2.
- A person's date of birth and expiry dates are calendar dates: they never shift with a time zone. Task 2.

### Task 1: the contract and the fake API

**Files:** modify `docs/superpowers/specs/2026-12-24-members-api-contract.md` (three routes), `e2e/fake-api/routes/members.mts`, `state.mts`, `scenarios.mts`; test `e2e/fake-api-members.spec.ts`.

**Produces:** on `FakeMember`, optional `preferredLanguage`, `person`, `addresses`, `identifiers`, `relatedParties`, `createdAt`, `updatedAt`; `MEMBER_IDS.achieng` (full detail, one minor nominee with a guardian), `.dormant` (no identifier, no related party); scenario `members-keys-unavailable`.

- [ ] **Step 1: failing spec.** `GET /members/{id}` has exactly the platform's keys; identifiers come by type and masked (`****5678`) for a non-author and whole for the author of a draft; a related party's `contact`, `guardian_contact` and `identification_number` are masked the same way and its `allocation_percent` is the string `"60.00"`; an unknown id is 404 `resource_not_found` tenant-wide and 403 `forbidden` branch-scoped; a malformed id is 400.
- [ ] **Step 2:** run it. Expected: FAIL, 404 on every route.
- [ ] **Step 3:** implement. `maskTail` shows `min(4, length / 2)` last characters; an email keeps its first letter and domain.
- [ ] **Step 4:** run it. Expected: PASS.

### Task 2: contracts and rules

Languages and countries are named by the regulatory profile's `languageName` and `marketName`.

**Files:** create, each with its test, `modules/members/record/member-record-contract.ts`, `member-record-rules.ts`, `member-record-service.ts`.

**Produces:**

```ts
export type MemberRecord; // memberSummary's fields, preferredLanguage, person | null, addresses[], createdAt, updatedAt
export type MemberIdentifiers; // memberId, rowVersion, masked, identifiers: { id, type, value, verificationStatus, expiresOn: string | null }[]
export type MemberRelatedParties; // memberId, rowVersion, masked, parties: RelatedParty[]
export const getMember: (memberId: string) => Promise<MemberRecord>; // cached: the layout and the overview share it
export function getMemberIdentifiers(memberId: string): Promise<MemberIdentifiers>;
export function getMemberRelatedParties(memberId: string): Promise<MemberRelatedParties>;

export function identifierTypeLabel(type: string): string; // NATIONAL_ID National ID, TAX_ID Tax number, REGISTRATION_NUMBER Registration number, else humanizeEnum
export function checkLabel(type: string, verificationStatus: string): string | null; // null for a phone or an email
export function addressLines(address: MemberAddress): string[];
export function partiesOfKind(parties: readonly RelatedParty[], kind: string): RelatedParty[];
export function nomineeShareTotal(parties: readonly RelatedParty[]): string; // "100.00", through lib/accounting's sumAmounts
export function registerHref(status: string): string; // the Register at the member's own status
```

- [ ] **Step 1: failing tests**, among them `nomineeShareTotal` of `"33.33"`, `"33.33"`, `"33.34"` is `"100.00"`; a phone number's check is `null`; a record with `person: null` parses.
- [ ] **Step 2:** run. Expected: FAIL. **Step 3:** implement. **Step 4:** run. Expected: PASS.

### Task 3: the record and its Overview

**Files:** create `app/(authenticated)/members/[memberId]/(record)/layout.tsx` (+ test) and `page.tsx`; modify `modules/members/register/components/member-directory-table.tsx` (the name links to the record).

- [ ] **Step 1: failing layout test:** a forbidden member shows "You don't have access to this member."; `resource_not_found` calls `notFound`; `data_keys.unavailable` shows "This member's protected details can't be opened right now."; a record shows its name as the one `h1`, "GF-000001 · Individual · Head Office", its status, and the tabs Overview, Addresses, Identity and contacts, Next of kin and nominees.
- [ ] **Step 2:** run. Expected: FAIL. **Step 3:** implement. Back goes to the Register, with `?status=` when the member's status is a Register status other than Active. Overview is two cards: Membership, Personal details (left out without a person). Addresses have a tab of their own (owner decision, 2026-12-24), a card for each. **Step 4:** run. Expected: PASS.

### Task 4: the other two tabs

**Files:** create `.../(record)/identity/page.tsx`, `.../(record)/related-parties/page.tsx`, `modules/members/record/components/identifiers-table.tsx`, `related-parties-section.tsx` (+ tests).

- [ ] **Step 1: failing component tests:** the identity table has Type, Number or contact, Checked, Expires, and "Not checked" / "Verified" / "Not verified"; a phone number or an email shows "Not applicable", since the platform never checks them; a masked set says "Only part of each value is shown."; nominees show each share as `60.00%` and "Shares come to 100.00%"; a nominee with a guardian shows the guardian's name and contact; each empty kind says "None recorded".
- [ ] **Step 2:** run. Expected: FAIL. **Step 3:** implement. **Step 4:** run. Expected: PASS.

### Task 5: ship

- [ ] `e2e/members-record.spec.ts`: from the Register to a record and through its tabs; a branch-scoped reader's forbidden member; a member with nothing recorded; keys unavailable; axe in the four cases; no horizontal page scroll at 375 px.
- [ ] README and AGENTS.md: an identifier set (one per type) and a member's related parties (at most the platform's request limit) are one member's bounded sets, read whole: a twenty-sixth, named exception.
- [ ] `pnpm check` and `pnpm test:e2e --trace off` clean; screenshots; commit; draft pull request on chunk 2's branch.
