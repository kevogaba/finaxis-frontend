# Members module: design

Status: **accepted for planning** (owner, 2026-12-24). The owner has settled the decisions below; this document
records them. Backend evidence: `kevogaba/finaxis-platform` `main` @ `647a9e9` (ADR 0062,
`docs/database/member-erd.md`, the controllers under `member/adapter/inbound/web`) and its open pull
requests 775 (employers and employment) and 776 (joint, group and corporate members, signatories). Gaps:
[`docs/backend-member-gaps.md`](../../backend-member-gaps.md). Build order:
[`2026-12-24-members-00-index.md`](../plans/2026-12-24-members-00-index.md). Wireframes: on the `pr-screenshots` branch, under `pr-224/`.

## Intent

The platform is getting a SACCO member register: capture, identity checks, approval, admission and the
life of a member after that. The frontend has only its settings (by-laws, member numbering). Branch
staff need to find a member, take an application over several visits, and have a second person check it.
The backend is still being built, so the module ships in chunks, each useful alone, and no chunk guesses
a route that does not exist.

"Member" here is a person or group who joins the society. The staff who sign in stay "Users & access".

## Goals, non-goals, anti-goals

- **Goals:** every member route the platform serves has a screen; an application can be left and
  resumed; every form looks like the ones the app has.
- **Non-goals:** changing the platform; self-service applications; shares, deposits and loans; the
  by-laws and member-number screens, which exist and stay in Administration.
- **Anti-goals:** personal data in a URL, a log or a test fixture taken from a real person; a page that
  claims a requirement the platform has not told us; a role-based UI; an unbounded list.

## Approaches and decisions

| #   | Question                       | Decision (owner, 2026-12-24)                                                                    | Rejected                                                                                                           |
| --- | ------------------------------ | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| D1  | Where members live             | A **Members** workspace at `/members`, as Accounting is                                         | A section in Administration: it mixes daily branch work with setup                                                 |
| D2  | How an application is captured | A short start form creates the draft; its page lists the sections, each saved on its own page   | One long wizard: nothing is saved until the end, and one submit would fan out to four writes that can half succeed |
| D3  | Search and the URL             | The criterion stays in page memory and is lost on refresh                                       | Putting it, or part of it, in the URL: ADR 0062 P11 forbids names and identity numbers there                       |
| D4  | Message templates              | Their own chunk after next of kin, in Administration                                            | First, or not at all: messages only go out once applications can be submitted                                      |
| D5  | Backend gaps                   | Recorded in `docs/backend-member-gaps.md`; an issue is opened only when the owner says so       | Silent workarounds                                                                                                 |
| D6  | Form layout                    | One left-aligned column, as the user, branch, role and by-law forms are                         | Fields side by side                                                                                                |
| D7  | Delivery                       | Stacked pull requests, one commit each, reviewed one by one until the whole of membership is in | One large pull request                                                                                             |

## Workspace and routes

`Members` is a route-level workspace inside the tenant context, wired as Accounting is
(`components/shell/workspace.ts`, `modules/members/members-module.ts` and `members-navigation.ts`,
`proxy.ts`'s prefixes and matcher, `auth/context-destination.ts`, the app switcher's tile, and a layout
that sends a platform context to `/platform-admin`). A holder of `member.view` or `employer.view` at any
scope may enter; anyone else sees the inline forbidden state.

| Navigation    | Route                   | Needs (at any scope) |
| ------------- | ----------------------- | -------------------- |
| Register      | `/members`              | `member.view`        |
| Find a member | `/members/find`         | `member.view`        |
| Applications  | `/members/applications` | `member.view`        |
| Employers     | `/members/employers`    | `employer.view`      |

A person has **one address for life**, `/members/[memberId]`, whatever their status, so a link kept from
the application still works after admission. "Back" goes to Applications or the Register by status. The
start form is `/members/applications/new`. Edit pages are `/members/[memberId]/edit/<section>`:
`name`, `personal`, `addresses` (and `addresses/physical`, `addresses/postal`), `identity`, one page per
person for next of kin, nominees and beneficiaries, then `employment` and `signatories`.

## Screens

**Register.** `GET /members`, page-numbered, with status and branch filters in the URL. The platform
takes one status, and no status means every one, drafts included, so the filter always holds one of
Active, Dormant, Suspended, Exiting or Exited, and starts at Active. Columns: name, member number, type,
branch, status. Branch options follow the business calendar's rule: the branch index for a tenant-wide
reader, the granted active branches otherwise. A branch-scoped reader is told that the list covers only
their branches.

**Find a member.** Search by name (at least three characters), member number (whole) or identity number
(type and whole value), through a Server Action to `POST /members/search`. The page says that searches
by identity number are recorded. The criterion and the page number are component state. AGENTS.md's rule
that list state is in the URL gains this as a named exception. A 429 says to wait a minute.

**Applications.** One tab per status, since the platform filters by one: Drafts, To verify (Submitted),
To decide (Under review), To admit (Approved), Rejected, Withdrawn. Until applications can be submitted
only Drafts is built. The tab is in the URL.

**Start an application.** Member type, first, middle and last name, home branch, preferred language.
Only Individual until platform 776 merges, so until then the type is not asked. Home branches are the
active ones where the reader holds `member.capture`: the branch index merged with the profile's own
branches for a tenant-wide holder, the granted branches otherwise. If none can be named (a tenant-wide
holder with neither `branch.view` nor a branch of their own), the page says that `branch.view` is needed
and shows no form.

Preferred language offers what the institution's pack supports, for a reader who holds
`regulatory_policy.view`; for anyone else it offers English and Swahili, and starts empty, which the
platform stores as English. A language the pack does not support is refused on save, at that field.

**The record.** `RecordHero` and tabs: Overview, Addresses, Identity, Next of kin and nominees, then Employment,
Signatories (not for an individual), Documents and Activity as their reads arrive. A tab appears only
when its read exists. A draft's Overview starts with the section list ("What is needed"), and its
author's main button goes to the first unfinished section.

- Until MG-1 lands the page knows only the platform's fixed rules (an individual needs a next of kin;
  nominee shares come to exactly 100.00%). Sections then read "Added" or "Not started", next of kin and
  nominees may read "To finish", and there is no "x of y complete".
- _Builder's rule for "Added" (my call):_ Personal details once a date of birth is recorded; Addresses,
  Identity and Employment once they hold one entry; Next of kin and nominees once there is a next of kin
  and the shares come to 100.00%. The main button goes to the first of Personal, Identity, and Next of
  kin and nominees that is not "Added". Addresses and Employment never hold it up, since we do not know
  that they are needed. When all three are added there is no main button until Submit exists (chunk 13).
- Only the draft's author may edit. Until MG-2 lands, that is `masked === false` on `GET
/members/{id}/identifiers`, which is true for exactly the author of a draft, with `member.capture` at
  the home branch. Edit actions are left out for everyone else.

**Edit pages.** Each saves one section and returns to the record, whose main button leads on. Every
section shares the member's `row_version`: a stale save (409 `member.stale`) says the application
changed and offers to reload, keeping nothing silently.

- _Name and membership_ (names, home branch, preferred language), _Personal details_ and _Addresses_ are
  pages over one route (`PUT /members/{id}`): each sends the loaded values of the others unchanged.
- _Addresses_ are filled in the first time in two steps, physical then postal, and afterwards edited one
  at a time from their own tab.
- _Identity and contacts_ replaces the whole set. It is masked for a non-author, who never reaches it.
- _Next of kin_, _Nominees_ and _Beneficiaries_ have a form each, one person per page, reached from their
  card on the tab (owner decision, 2026-12-24). A nominee has nine fields, so two steps. Guardian fields appear for a nominee under 18 on the business date, where the
  reader holds `business_date.view`, and otherwise on today's date in the organisation's time zone. The
  two can differ, so a `member.guardian_required` refusal also reveals them on every nominee. Shares are
  decimal strings summed in hundredths, never floats. A total under 100.00% can be saved; one above
  cannot.

**Employers and employment** (after 775), **signatories** (after 776), and **verify, decide, admit and
documents** (after issue 543) follow the approved wireframes; their fields are settled by each chunk's
contract capture. The verifier types the number from the document and never sees the stored one.

**Message templates** are a page in Administration: the platform's text in each language, and the
institution's own wording where it has one, under `notification_template.view` and `.manage`. One person
saves; the change history keeps the old text. The platform publishes neither the placeholders each
message takes nor a version check on the save (MG-9), so the module keeps its own copy of the event
catalogue, pinned by a test, and the save re-reads the template first and refuses when its `row_version`
moved since the page opened.

## Forms

Every form is the user, branch and by-law forms' shape, and `docs/ui-patterns.md` ("Forms") now says so:
one card, one left-aligned column 640 px wide, one field per row, label above and help below, an
asterisk on what is required and "Optional." under what is not, a select for one choice of several,
sections under a heading in the same column, and Cancel then the one filled button at the column's right
edge. An edit page has the trail above its title and no tabs or actions. A form or a step has at most
eight fields: more are steps, and each step is then edited on its own (owner decision, 2026-12-24).

## Personal data

- Names, identity numbers and dates of birth never enter a URL, a log line, an error message or an
  analytics event. A field error names its field, never its value.
- Identity inputs set `autoComplete="off"`. Server Components pass a client form only what it edits.
- Fake-API people are invented. Screenshots use only them, since the repository is public.

## Errors

`MemberErrors` codes are named per action in plain words. Refusals that can only concern one field go to
it (`member.language_not_supported`, `member.home_branch_not_active`). A refusal about one person or one
number in a set does not say which (MG-8), so the form checks the same rules first, person by person,
and marks the field; a refusal that still comes back is the form's message, and the platform's detail
text is never parsed. The rest (`member.not_author`, `member.not_draft`) are the form's message too. An
unknown code gets the standard safe text.

## Testing

Each chunk: contract tests over the captured wire shape, rule and component tests, fake-API routes that
mirror the platform's refusals and target-aware reads, and e2e for a tenant-wide holder, a branch-scoped
holder, a non-author and a reader without the code, with axe and a 375 px check. `pnpm check` and `pnpm
test:e2e` pass on every branch of the stack on its own base.

## Left to the builder

Component names and file splits, icons, exact copy within the rules above, and how the body-carried
search is added to `lib/api/tenant-api.ts` (it takes no idempotency key).
