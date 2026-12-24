# Members 04: find a member

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a holder of `member.view` finds a member by part of a name, a whole member number, or a whole identity number or contact, and opens their record.

**Architecture:** `/members/find` is a client form over a read-only Server Action to `POST /api/v1/members/search`. The criterion and the page live in component state only (design D3), so nothing a person types reaches a URL, the browser's history or a log.

**Tech stack:** Next.js 16 App Router, React Hook Form with zod, MUI v9, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md` ("Find a member", "Personal data"). Platform source at `647a9e9`: `MemberController.search`, `SearchMembersRequest`, `MemberSearchReader`, `IdentifierNormalisation`.

## Global constraints

- Exactly one criterion: `member_number` (at most 100 characters), `name` (3 to 200 after trimming) or `identifier` (`identifier_type`, `value` at most 254).
- The route is a `@BodyCarriedRead`: no `Idempotency-Key`, no idempotency record, 30 searches a minute for one person (429 `rate_limit_exceeded`).
- A search by identifier is audited by the platform (type and hit count, never the value). The page says so before the person searches.
- Results are target-aware and cover every status, applications included.
- One commit: `feat(members): find a member without putting the search in the address`.

## Review focus

- Changing the form while a search runs never shows the old answer under the new words. Task 3.
- Another tab switched the institution: the search refuses instead of listing another society's people. Task 2.
- The platform refuses a value that is not valid for its type (422 `member.identifier_invalid`): the message is at the value's field. Tasks 2 and 3.
- Too many searches: the page says to wait a minute, and keeps what was typed. Tasks 2 and 3.
- A result page emptied since the first one was read shows the last page that has rows. Task 2.

### Task 1: the contract, the fake API and the body-carried read

**Files:** `docs/superpowers/specs/2026-12-24-members-api-contract.md`; `e2e/fake-api/routes/members.mts`, `state.mts`, `scenarios.mts`, `e2e/fake-api-members.spec.ts`; `auth/backend-api.ts`, `lib/api/tenant-api.ts` and their tests.

**Produces:** `backendApi.postRead(path, body, headers, contextToken)`; `apiSearch(path, body, schema)`; scenario `members-search-limited`.

- [ ] Failing specs: each criterion finds its member; none or two criteria and a two-character name are 400 `invalid_parameter`; `0700 000 101` finds `+254700000101`; a bad value is 422; a branch-scoped reader finds only its branches' members; a search by identifier writes one audit row without the value, the others none; the 31st search in a minute is 429. `apiSearch` sends no `Idempotency-Key` and parses the answer.
- [ ] Implement, and run them green.

### Task 2: the criterion and the action

**Files:** create `modules/members/find/search-criterion.ts`, `search-actions.ts`, each with its test.

**Produces:**

```ts
export const searchFormSchema; // { by: 'name' | 'number' | 'identifier', identifierType, value }
export type SearchFormValues = z.input<typeof searchFormSchema>;
export function searchBody(values: SearchFormValues): Record<string, unknown>;
export type SearchOutcome =
  | { kind: 'found'; rows: MemberRow[]; page: PageMetadata }
  | { kind: 'refused'; message: string; field: 'value' | null };
export async function searchMembers(
  contextOrganisationId: string,
  values: SearchFormValues,
  page: number,
): Promise<SearchOutcome>;
```

- [ ] Failing tests, then the code: the action validates again, checks the institution, names each row's branch, reads the last page when the asked one is past the end, and answers a failure rather than redirecting, but for a lost session.

### Task 3: the page

**Files:** create `app/(authenticated)/members/find/page.tsx`, `modules/members/find/components/find-member.tsx` with its test; modify `modules/members/members-navigation.ts` (Find a member), `components/data-display/route-skeleton.tsx` (`find` opens a form).

- [ ] Failing component tests: the fields follow "Search by"; Search sends the values once; the count is announced; a change clears the answer and drops a running search's; a page change repeats the submitted search; a refusal keeps the typed text.
- [ ] Implement in one 640 px column, then the results table the Register uses.

### Task 4: browser tests, words and gates

- [ ] `e2e/members-find.spec.ts`: find by name and open the record; nothing typed is in the URL; by a local phone number; a refused value at its field; too many searches; a branch-scoped reader; axe and 375 px.
- [ ] AGENTS.md: the search is the named exception to "list state is in the URL", and a body-carried read goes through `apiSearch`. README tree. Index: link this plan.
- [ ] `pnpm check`, `pnpm test:e2e`, screenshots, one commit, draft pull request.
