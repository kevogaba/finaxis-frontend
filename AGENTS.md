<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Finaxis frontend rules

- Run `pnpm check` after any implementation change; run `pnpm test:e2e` when the change touches
  rendered UI. Do not consider a change done until both are clean.
  The git hooks do not run e2e or the build: pre-commit runs prettier on staged files, then lint,
  typecheck and unit tests once each, there is no pre-push hook, and CI is the build and e2e gate. So run `pnpm test:e2e` yourself
  for UI changes before you push, and treat a red CI e2e run as a failed change.
- Do not bypass TypeScript or ESLint errors (no `@ts-ignore`, `@ts-nocheck`, unsafe `any`, or
  disabling rules to silence a warning). Fix the underlying issue.
- Do not add another UI/component framework (Chakra, Ant Design, shadcn/ui, styled-components,
  Bootstrap, etc.) or a global state library. MUI + Tailwind (layout only) is the whole stack.
- Every page follows `docs/ui-patterns.md` (owner decision, 2026-12-23): header actions only through
  `HeaderActions` (at most one filled and one outlined button, the rest in the "More actions" menu),
  no disabled actions (leave the action out; `RecordHero`'s `note` says why only when the reader can
  act on it), blocks spaced by `PageStack`, header and tabs in a `layout.tsx`, tab pages in
  `TabContent` (never a `loading.tsx` beside that layout: the header would go stale), and a section
  `loading.tsx` with `RouteSkeleton`. ESLint's "UI patterns" rules enforce it.
- Every phone number is entered through `PhoneField` (`components/data-display/phone-field.tsx`) and stored
  as E.164 (owner decision, 2026-12-24): schemas check it with `isPhoneNumber` (`lib/phone.ts`, on
  `libphonenumber-js`), never a regex, and a free-text contact goes through `contactProblem` and
  `withPhoneAsE164`. Pass it `getOrganisationCountry()`; ESLint refuses `type="tel"` elsewhere.
- Every form holds its unsaved changes with one line, `useUnsavedForm(control)` or
  `useUnsavedChanges(unsaved)` (`components/navigation/unsaved-changes.tsx`), every link is
  `components/navigation/next-link.tsx`, and a control that leaves the page without a link goes
  through `guard` (`docs/ui-patterns.md`, "Unsaved changes").
- Use MUI theme tokens instead of raw colors — add values to `theme/tokens.ts` (and their types to
  `theme/theme.types.ts`, wiring them in `theme/create-finaxis-theme.ts`) rather than hardcoding
  hex/rgba values in components; the contrast gate in `theme/tokens.test.ts` covers new pairs.
- Tailwind is for layout composition only (flex, grid, gap, width/height, positioning,
  visibility). It must never override MUI component internals; MUI owns component visuals,
  typography, and semantic color.
- Server Components are the default. Add `'use client'` only where interaction, browser APIs, or
  MUI hooks (e.g. `useColorScheme`) require it — keep client boundaries as narrow as possible.
- Never pass a function prop (including `sx={(theme) => ...}` callbacks or `component={Link}`)
  from a Server Component into a Client Component — Next.js 16 rejects it. Use plain-object `sx`
  with dotted palette-path strings (e.g. `sx={{ color: 'brand.onNavy' }}`), and route `next/link`
  through `components/navigation/next-link.tsx` when a Server Component needs to pass it as a
  `component` prop.
- Never pass a pre-built React element from a Server Component into an MUI prop that MUI gates
  with `isValidElement`/`cloneElement` (e.g. Chip `icon`/`avatar`/`deleteIcon`). React's Flight
  client can deliver it to SSR as a lazy wrapper, MUI drops it, and hydration fails. Render that
  component in a small `'use client'` file that builds the element itself and takes only primitive
  props (see `modules/administration/business-date/components/business-date-chip.tsx`).
- This is Material UI v9: some props renamed since earlier majors (e.g. `Stack`'s
  `alignItems`/`justifyContent`/`flexWrap` and `Checkbox`/`Radio`'s `inputRef`/`inputProps` moved
  to `sx` / `slotProps.input`). Check `node_modules/@mui/material/package.json` version and the
  installed major's migration guide before assuming an older API shape. `Typography`, `Box`,
  `Stack`, `Grid` and `DialogContentText` also drop a dotted palette path in `color`
  (`color="text.secondary"` emits no colour rule, so the text inherits its parent's): write
  `sx={{ color: 'text.secondary' }}`, or `color="textSecondary"` on `TruncatedText`. MUI `Link`
  still honours a dotted `color`. An ESLint rule in `eslint.config.mjs` enforces it.
- Mutations are Server Actions built on `runServerAction` (`lib/api/action-result.ts`), which calls
  through `apiPost`/`apiPut`/`apiPatch`/`apiDelete` (`lib/api/tenant-api.ts`). Forward the
  idempotency key the form minted when it opened (`ReasonDialog` does this) — never generate one
  per request — so a retry after a failure replays instead of repeating the change. When
  uncontrolled fields (a reason, a date) must survive a failed submit, dispatch the
  `useActionState` action yourself from `onSubmit` inside `startTransition`, never through
  `<form action={fn}>` — React resets every uncontrolled field on every submit outcome via
  `requestFormReset` when the DOM `action` prop drives it (`ReasonDialog`/`ConfirmDialog`). That
  reducer must wrap its call in `try/catch`, call `unstable_rethrow(error)` first so a
  redirect/`notFound()` keeps propagating, and only then return a safe synthesized failure — an
  escaped rejection reaches `app/error.tsx` and loses the dialog's typed input and idempotency key.
  The posting rule preview and dry run (`modules/accounting/posting-rules`'s `useSimulation`) are the first
  exception to the key rule: they write nothing, so each run sends a new key, or the platform would
  replay the earlier answer. The check of a file of members'
  opening shares (`modules/shares/openings/opening-shares-actions.ts`) is the second: it writes nothing either, and the load
  after it uses the form's key.
- When one submit fans out to several backend writes (granting several permissions), derive each
  write's `Idempotency-Key` from the form's minted key and the item (`derivedKey` in `lib/api/derived-key.ts`; first used in
  `modules/administration/roles/role-actions.ts`), never a fresh random key, so a retry replays the
  writes that already landed.
- Multi-field forms use React Hook Form with the zod resolver and merge a Server Action's
  `fieldErrors` back with `applyFieldErrors` (`lib/apply-field-errors.ts`). Dialogs with one or
  two fields keep `useActionState` + native constraints. Name specific guard failures (a 409/403
  with a known cause) in the action, never with a raw backend message.
- A form, or one step of a form, has at most 8 fields (owner decision, 2026-12-24). More than that is
  organised in steps with `WizardForm`, never one long form, and what a step saved is then edited on
  a small form of its own. Different things get different forms, each on its own page (next of kin,
  nominees and beneficiaries), never one form of repeated blocks. Forms older than this rule follow it
  when they are next changed.
- Multi-step forms use `components/data-display/wizard-form.tsx`'s `WizardForm` (the themed MUI
  `Stepper` and a sticky action bar) with one React Hook Form across the steps: Continue
  `trigger`s the step's own fields, the last step submits them all with one idempotency key, and
  a server field error returns to its step (see
  `modules/platform-administration/tenants/components/tenant-draft-wizard.tsx`). The form
  validates on Continue, never on blur (a blur-added error line would move Continue under the
  pointer); a choice validates its own field. While mounted, `WizardForm` keeps at least 140 px
  of page scroll padding below (its action bar wraps to two rows, 114 px, on a narrow viewport),
  and the bar's measured height plus 26 px when that is more (larger text, zoom), and
  `app/globals.css` keeps 80 px above for the sticky app bar, so a sticky bar never covers a
  control the keyboard reaches (WCAG 2.4.11).
- Every data-listing UI (both workspaces; new lists especially) is server-paginated with state in
  the URL: page sizes come from `lib/api/paging.ts`'s `PAGE_SIZES`, and lists render
  `TablePaginationBar` (`components/data-display/table-pagination-bar.tsx`) plus, where the list
  has filters, `ListToolbar`. Keyset (cursor) lists render `CursorPaginationBar`
  (`components/data-display/cursor-pagination-bar.tsx`) instead. Both route every client-side rewrite of a list's URL query params
  through `components/data-display/use-list-navigation.ts`'s `useListNavigation()` — never an
  ad-hoc `new URLSearchParams(...)` plus `router.push`. The account ledger's sealed cursor (up to
  4096 characters, caller-bound, 30-minute life) renders `CursorPaginationBar` with `withoutTrail`:
  `cursor` alone in the URL, First page instead of Previous, and a refused cursor restarts at page
  one. Never introduce an unpaginated list endpoint or view. One exception predates this pattern:
  `components/context/pagination-controls.tsx` (the pre-shell organisation/branch selection
  lists in `/select-context`, which have no URL to hold state). The profile's assigned-branches
  table (`app/(authenticated)/profile/contexts/page.tsx`) is a second, named exception: it lists
  only the signed-in user's own branch assignments from `/auth/me`, which has no paging (it also
  listed SUSPENDED branches, which the paginated `/auth/branches` omits, until platform #170 made
  it list ACTIVE ones only, `docs/backend-gaps.md` BG-23) — bounded by one user's
  assignments, so it is no licence for an unbounded list (plan
  `docs/superpowers/plans/2026-09-27-admin-parity-15-profile.md`).
  The settings catalogue (`modules/administration/settings`) is a third, named exception: it is a
  bounded form, not a data-listing directory — the fixed catalogue plus the tenant's stored keys,
  read in one request with a bounded page size (`?size=100`, the backend maximum) — so it is no
  licence for an unbounded list (plan
  `docs/superpowers/plans/2026-09-27-admin-parity-13-settings.md`, Ruling 6), and so are the requests to turn a second-person
  check off that wait (one page of 100, at most one for each check; the Requests tab is paginated). An institution
  record's Settings tab (`app/(authenticated)/platform-admin/tenants/[tenantId]/(record)/settings`,
  `listPlatformSettings`) is the same kind of read: the platform returns only its platform-only
  keys (today one), read once with `?size=100` (plan
  `docs/superpowers/plans/2026-11-24-bg-adopt-22-platform-settings.md`).
  The role grant drawer's catalogue (`modules/administration/roles`'s `getPermissionCatalogue` and
  `listGrantedCodes`) is a fourth, named exception: it is a picker's option set, not a data-listing
  directory — one bounded page of 100 plus the role's granted-code set, each read once and
  filtered client-side — so it is no licence for an unbounded list (plan
  `docs/superpowers/plans/2026-10-01-admin-parity-09-roles.md`, Ruling 6).
  The user record's Assign-branch drawer's options (one page of 100 ACTIVE branches, saying so
  when there are more), its Assign-role drawer's options (the role index's first 500 roles by
  name, saying so under the Role field when there are more; and for branch scope the branches on
  one page of 100 of the user's ACTIVE branch assignments, saying so when there are more, under
  the Scope field when that page held none of theirs and under the Branch field when it held
  some) and its Edit membership dialog's Primary branch options (the Assign-branch drawer's page
  of 100 ACTIVE branches by name, read only where the holder has `branch.view` somewhere, always
  with the current primary branch added, saying so when there are more, and with
  `SCOPED_BRANCHES_NOTE` for a branch-scoped view; plan
  `docs/superpowers/plans/2026-11-24-bg-adopt-19-membership-edit.md`) are a fifth, named
  exception: a picker's option set, not a data-listing directory — no licence for an unbounded
  list (plan `docs/superpowers/plans/2026-10-03-admin-parity-10-users.md`, Rulings 8 and 11). The
  record's Branch assignments tab is no exception: the platform pages it
  (`listUserBranchAssignments`, BG-09; plan
  `docs/superpowers/plans/2026-11-24-bg-adopt-16-member-reads.md`).
  The platform overview's Needs attention table
  (`modules/platform-administration/overview`'s `attentionView`) is a sixth, named exception: a
  bounded preview of at most 5 institutions pending approval and 5 drafts, oldest first, each
  with a link to the paginated, filtered institution directory ("View all N …") when there are
  more. The overview's counts come from the reads' `totalItems` (`size=1` or the five-row
  preview's total), with no scan. It is no licence for an unbounded list (plan
  `docs/superpowers/plans/2026-10-03-admin-parity-17-platform-records.md`, Ruling 10).
  The user approval page's Requested access (`modules/administration/approvals`'s
  `listRequestedRoles` and `listRequestedBranches`: one page of 100 ACTIVE role assignments and
  one of 100 ACTIVE branch assignments, each saying so when there are more) is a seventh, named
  exception: one pending member's access shown before a decision, not a data-listing directory,
  with their record holding the rest — no licence for an unbounded list (plan
  `docs/superpowers/plans/2026-10-04-admin-parity-12-approvals.md`, Ruling 8).
  The Invite user wizard's pickers (`app/(authenticated)/admin/users/new/page.tsx`: one page of 100
  ACTIVE roles and one of 100 ACTIVE branches, by name, each saying so when there are more) are an
  eighth, named exception: a picker's option set, not a data-listing directory — no licence for an
  unbounded list (plan `docs/superpowers/plans/2026-10-12-admin-parity-11-invite-wizard.md`,
  Ruling 10).
  The administration overview's Pending approvals and Recent activity cards
  (`modules/administration/overview`: at most five requests, users then branches, beside the
  queue's tab counts, from one bounded users read of at most 100 that reads past identities still
  provisioning (BG-11) and one five-row branch read; and the five latest audit events; each card
  links to its paginated list, and the counts come from `totalItems`, with no scan) are a ninth,
  named exception: bounded previews, not data-listing directories — no licence for an unbounded
  list (plan `docs/superpowers/plans/2026-10-18-admin-parity-14-overview.md`, Ruling 10).
  The platform Users directory's Institution filter (`app/(authenticated)/platform-admin/users`:
  one page of 100 institutions by name, the platform organisation included, saying so when there are
  more; read only where the holder has `tenant.view` tenant-wide, with no read, no filter and no
  `organisation_id` from the URL without it, and a note when the read fails) and the account
  record's Institutions table (the detail's at most 100 memberships, newest first, saying so when
  there are more) are a tenth, named exception: a picker's option set and one account's bounded
  memberships, not a data-listing directory — no licence for an unbounded list (plan
  `docs/superpowers/plans/2026-11-24-bg-adopt-21-platform-users.md`). The directory itself is
  server-paginated and is no exception.
  The manual journal wizard's account picker (a journal's own lines carry their account names)
  (`modules/accounting/journals/account-options.ts`'s `getChartIndex`: the chart read through its
  keyset cursor in pages of 100, at most five pages (500 accounts), read only where the holder has
  `gl_account.view` tenant-wide, filtered client-side to active postable accounts open to manual
  posting that are not control accounts, and saying so when the chart has more) are an eleventh,
  named exception: a picker's option set and a name lookup, not a data-listing directory — no licence
  for an unbounded list (plan `docs/superpowers/plans/2026-12-16-accounting-04-manual-journals.md`,
  R6; AG-8). The account mapping set form's 28 role pickers (`modules/accounting/mapping-sets`) reuse
  the same read, filtered to the accounts each role allows, and so do the posting rule version form's leg
  pickers (`modules/accounting/posting-rules`), whose Mapping set picker reads one page of 100 approved sets by
  code, saying so when there are more, a read the entrance fee's setting (`member_fee_mapping_set_id`) is chosen from too
  (plan
  `docs/superpowers/plans/2026-12-23-accounting-completion-07b-posting-rules.md`). A version record also reads
  its rule's newest 100 versions to say what an approval replaces, and the dry run to start from the one in force.
  The surplus appropriation form's reserve picker (`modules/accounting/appropriations/appropriation-options.ts`) reuses
  the chart read too, filtered to the equity accounts a transfer may go to.
  The posted-journal search's and the report pages' Branch filter (`modules/accounting/posted-journals/posted-service.ts`'s
  `postedBranchOptions`, the same options for `journal.view` (posted journals) and
  `accounting_report.view` (reports): for a reader holding the code tenant-wide, the branch index
  (`getBranchIndex`, at most 500 branches by name) with the profile's branches; for a branch-scoped
  reader, only the ACTIVE branches its grants name) is a twelfth, named exception: a filter's option
  set, not a data-listing directory — no licence for an unbounded list (plan
  `docs/superpowers/plans/2026-12-16-accounting-05-posted-journals.md`, R12; the report filter, plan
  `docs/superpowers/plans/2026-12-16-accounting-06-reports.md`, R3). The members Register's Branch filter is the
  same kind (`lib/api/branch-options.ts`'s `viewableBranchOptions` on `member.view`, saying so past 500 branches;
  plan `docs/superpowers/plans/2026-12-24-members-02-workspace-register.md`).
  The accounting reports (`modules/accounting/reports`: the trial balance, account roll-up, balance
  sheet, income statement, cash flow statement and changes in equity) are a thirteenth, named exception: the platform serves each whole
  (`ReportController`: one row per account with a balance or movement, or every chart node beneath
  the root at depth at most 6, with no row cap beyond the tenant's chart; the last two, `ClassifiedStatementController`, one row or
  column per reporting line of the pack), so they are reports, not
  data-listing directories — no licence for an unbounded list. The account ledger is paged (plan
  `docs/superpowers/plans/2026-12-16-accounting-06-reports.md`, R18).
  The institution wizard's Regulatory pack picker and the institution record's Regulatory pack line
  (`modules/platform-administration/regulatory/pack-service.ts`'s `listCountryPacks`: one country's
  packs, one page of 100, read with or without the ACTIVE filter) are a fourteenth, named exception: a
  picker's option set and one record's pack name, not a data-listing directory — no licence for an
  unbounded list (plan `docs/superpowers/plans/2026-12-22-regulatory-01-onboarding.md`), and so is the
  binding request form's pack picker (`app/(authenticated)/platform-admin/tenants/[tenantId]/regulatory-pack/request`,
  the same read, one page of 100; plan `docs/superpowers/plans/2026-12-22-regulatory-06-pack-bindings.md`),
  and so are the binding history's pack names (`.../(record)/regulatory-pack`: the country's packs, one
  page of 100 without the ACTIVE filter, a name lookup that falls back to the code) and the pending-request
  check (one row of the list, `status=PENDING_APPROVAL`). The wizard's
  read is the one read done through a Server Action (`listPacksForCountry` in
  `modules/platform-administration/regulatory/pack-actions.ts`), which answers a failure rather than
  redirecting, so a failed or forbidden read never blocks saving a draft.
  The regulatory profile's parameter table (`modules/administration/regulatory-profile`, the page
  `app/(authenticated)/admin/regulatory-profile`, `getRegulatoryProfile`) is a fifteenth, named
  exception: a read-only view of one pack version's stored parameters, which the platform bounds
  at the version's own key set (at most 100, `GET /api/v1/tenant/regulatory-profile`), not a
  data-listing directory: no licence for an unbounded list (plan
  `docs/superpowers/plans/2026-12-22-regulatory-02-profile.md`, Task 1).
  The authority limit propose form's pickers (`app/(authenticated)/admin/authority-limits/new`:
  one page of 100 ACTIVE roles by name, and one of 100 ACTIVE-membership people, each saying so under
  its field when there are more; a failed people read leaves only the role subject, with a note)
  are a sixteenth, named exception: pickers' option sets, not a data-listing directory — no licence
  for an unbounded list (plan `docs/superpowers/plans/2026-12-22-regulatory-03-authority-limits.md`,
  Task 2). The authority limits list and its record are paginated like any directory.
  The business calendar list's Branch filter and the closure form's Scope picker
  (`lib/api/branch-options.ts`'s `viewableBranchOptions` and `business-calendar-rules.ts`'s
  `proposalScope`: for a tenant-wide reader, the branch index (`getBranchIndex`, at most 500 branches by
  name); for a branch-scoped reader, only the ACTIVE branches its view or propose grant names) is a
  seventeenth, named exception: a filter's and a picker's option set, not a data-listing directory —
  no licence for an unbounded list. The closures and holidays lists themselves are paginated like any
  directory (plan `docs/superpowers/plans/2026-12-22-regulatory-04-business-calendar.md`, Task 1).
  The platform's pack version record
  (`app/(authenticated)/platform-admin/regulatory-packs/[packId]/versions/[versionId]`) is an
  eighteenth, named exception: its parameters are one version's whole set (at most 100, by key,
  `GET .../versions/{version_id}`, not paged) and its changes are the platform's diff of that set
  (the keys that differ), both shown in one table each. Neither is a data-listing directory, so no
  licence for an unbounded list. The pack list and a pack's version list are paginated like any
  directory (plan `docs/superpowers/plans/2026-12-22-regulatory-08-pack-versions.md`, Task 1).
  The opening balance line editor (`app/(authenticated)/accounting/opening-balances/[batchId]/lines`)
  is a nineteenth, named exception: a save replaces the whole set, so `readAllOpeningLines` reads every
  line (at most 2,000, in pages of 100) and opens the editor only when all of them belong to one
  `row_version`; the editor pages them in the browser, 25 at a time. Its pickers are option sets: the
  chart up to 2,000 accounts, saying so when there are more, and the branch index.
  None is a data-listing directory, so no licence for an unbounded list. The
  batch list and the record's lines are paginated like any directory (plan
  `docs/superpowers/plans/2026-12-23-accounting-completion-03a-opening-balances.md`).
  The twentieth is retired: the Accounting approvals page is one paginated list of every kind now
  (`modules/accounting/approvals`, `GET /accounting/approvals`), so it holds no previews. **A new kind of
  accounting approval joins `APPROVAL_KINDS`** in `approvals-rules.ts`.
  The approved tolerances behind the tolerance pages' "is
  the check on" text and their disabled reasons (`readApprovedTolerances`: one page of 100
  `status=APPROVED`, at most one per currency and the default; more than that, or a failed read, counts
  as unknown) are a twenty-first, named exception: a lookup, not a data-listing
  directory, so no licence for an unbounded list (plan
  `docs/superpowers/plans/2026-12-23-accounting-completion-04b-tolerances.md`, Tasks 2, 4 and 5).
  The FX revaluation preview (`/accounting/fx-revaluations/periods/[periodId]`, `getRevaluationPreview`:
  one row for each foreign-currency account and branch with a balance) is a twenty-second, named exception: the
  platform answers it whole, as the figures one run would post; no licence for an unbounded list. The runs
  and a run's lines are paginated (plan
  `docs/superpowers/plans/2026-12-23-accounting-completion-05-fx-revaluation.md`, Task 2).
  The reporting line pickers (`/accounting/accounts/[accountId]/reporting-lines`, `readReportingLines`: the
  pack's lines in pages of 100, at most 1,000, saying so when there are more) and an account's own lines (one
  page of 50, the platform's maximum) are a twenty-third, named exception: a picker's option set and one account's
  bounded set, no licence for an unbounded list. The unclassified accounts are paginated (plan
  `docs/superpowers/plans/2026-12-23-accounting-completion-08-account-classification.md`, Tasks 1 and 3).
  The chart templates on offer (`/accounting/accounts/templates`, `listOfferedTemplates`: one page of 100, saying so
  when there are more) are a twenty-fourth, named exception: a regulatory pack's few templates beside the requests,
  which own the page's URL; no licence for an unbounded list. A template's accounts and the requests are paginated
  (plan `docs/superpowers/plans/2026-12-24-platform-drift-02a-chart-templates.md`).
  The twenty-fifth is retired: a posted appropriation and a posted opening batch name their own journals.
  A member's identifiers (at most one of each type), employments (at most 20), signatories (at most 50), documents (at most 22) and next of kin,
  nominees and beneficiaries (at most 20 in one save) on their record (`modules/members/record`) are a twenty-sixth, named exception: one member's own bounded
  sets, which the platform answers whole; no licence for an unbounded list (plan
  `docs/superpowers/plans/2026-12-24-members-03-record.md`), and so are what one change to a member does to each of them and its files
  (`modules/members/changes`). The queue of changes and a member's own are paginated.
  The member search (`/members/find`, `modules/members/find`) is a twenty-seventh, named exception, to the URL rule
  alone: it is server-paginated, but its criterion and page are component state, because a name or an identity number
  may never be in a URL (platform ADR 0062 P11). No field in it has a `name`, so a submit before hydration puts
  nothing in the address either (plan `docs/superpowers/plans/2026-12-24-members-04-find.md`).
  An application's Home branch picker (`modules/members/applications/application-choices.ts`: the branch index, at most
  500 branches by name and saying so when there are more, with the profile's branches, kept to the ACTIVE ones where
  the holder has `member.capture`) is a twenty-eighth, named exception: a picker's option set, no licence for an
  unbounded list. The applications list is paginated (plan `docs/superpowers/plans/2026-12-24-members-05-start.md`).
  The Add employment form's Employer picker (`activeEmployerOptions` in `modules/members/employers/employer-service.ts`:
  the ACTIVE employers, at most 500, saying so when there are more, from the platform's `capture-options`) is
  a twenty-ninth, named exception: a picker's option set, no licence for an unbounded list. The employers list is
  paginated (plan `docs/superpowers/plans/2026-12-24-members-10-employment.md`).
  What the check of an import found (`modules/members/imports`, `getImportReport`: the platform's whole report, at most
  5,000 findings) is a thirtieth, named exception: it is read once and shown as one row for each kind of finding and
  column, so the platform's closed set of codes bounds it; no licence for an unbounded list. The imports are paginated
  (plan `docs/superpowers/plans/2026-12-26-members-26-imports.md`).
  A share product's terms form (`modules/shares/products`) reuses the approved mapping sets picker (one page of 100, saying
  so when there are more), a product's record finds its approved and waiting terms in its newest 100 versions, and the products
  list reads one version for each of its rows, because the platform's list names no terms (SG-2, SG-3): together a thirty-first,
  named exception, a picker's option set and lookups; no licence for an unbounded list. The products and a product's versions
  are paginated (plan `docs/superpowers/plans/2026-12-26-shares-02-products.md`).
  The Members' shares tab of an opening balance batch (`/accounting/opening-balances/[batchId]/member-shares`) reads all of
  the batch's own lines (`readAllOpeningLines`, at most 2,000) to compare each branch's share capital (SG-5), and the form
  for one member offers one page of 100 share products, saying so when there are more: a thirty-second, named exception, a
  lookup and a picker's option set, no licence for an unbounded list. The members' lines are paginated (plan
  `docs/superpowers/plans/2026-12-26-shares-03-openings.md`).
  The names on a page of share accounts are one member read a row (`readMembers`), at most the page's size, because the
  platform names none (SG-7), and that list's Branch and Product filters are the option sets described above. The accounts
  and an account's movements are paginated, and its statement renders `CursorPaginationBar` with `withoutTrail`, as the account
  ledger does (plan `docs/superpowers/plans/2026-12-26-shares-04-accounts.md`).
  The payment form's Share product picker (`/shares/accounts/pay`, `paymentOptions`: the first 20 products, one terms read
  each, saying so when there are more, or the products of the member's own accounts without `share_product.view`) is a
  thirty-third, named exception: a picker's option set, no licence for an unbounded list (plan
  `docs/superpowers/plans/2026-12-26-shares-05-payments.md`).
  The Requests lists (`/shares/requests`: transfers, reversals and loan offsets) are paginated, and their names are one member
  read a row like the accounts'. A reversal's record finds the payment it undoes among the account's newest 100 movements
  (`reversedPayment`, SG-8), saying so when it isn't there: a thirty-fourth, named exception, a lookup, no licence for an
  unbounded list (plan `docs/superpowers/plans/2026-12-26-shares-06-requests.md`).
  What each nominee of a member who died receives (`modules/shares/buildup`, `readNomineeParts`, on the share account's record)
  is a thirty-fifth, named exception: one member's own nominees, at most 20, which the platform answers whole; no licence for
  an unbounded list. Behind on shares (`/shares/behind`) is a keyset list whose page may be empty and still have a next one:
  say that there are more to check, never that nobody is behind, and pass `CursorPaginationBar` `sparse` (plan
  `docs/superpowers/plans/2026-12-26-shares-07-behind.md`).
  The dividend forms' Surplus picker (`surplusOptions`: the newest 10 posted appropriations, one read each, because the
  platform's list names no lines, SG-10), their rate for each share product (one page of 100 products, saying so when there are
  more) and the product names on a dividend's record are a thirty-sixth, named exception: a picker's option set, a form's
  fields and a name lookup, no licence for an unbounded list. The dividends and a dividend's accounts are paginated (plan
  `docs/superpowers/plans/2026-12-26-shares-09-dividends.md`).
  A bank account's form (`/payments/accounts/new`, and its layouts on `/edit`) offers the branch index, one page of 100
  approved mapping sets and one page of 100 file layouts in use for each kind of file, saying so when there are more: a
  thirty-seventh, named exception, pickers' option sets, no licence for an unbounded list. The accounts and the file layouts
  are paginated (plan `docs/superpowers/plans/2026-12-27-payments-03-bank-accounts.md`).
  The tills and vaults (`/payments/tills`) are paginated, and who holds each is one read a row of its newest day
  (`latestSessions`), at most the page's size, because the platform's list names nobody (PG-6): a thirty-eighth, named exception,
  a lookup, no licence for an unbounded list (plan `docs/superpowers/plans/2026-12-27-payments-04-tills.md`).
  A teller's own till (`/payments/till`) offers the tills nobody has open from the first 50 of the selected branch, one read each
  (`freeTills`), the Send cash form the first 100 tills in use (`destinationChoices`), and the page shows the newest 20 of each kind
  of cash on its way (`movingCash`), each saying so when there are more. The names of the tills on a page of transfers are one read a
  till (`readEnds`, PG-7). Together a thirty-ninth, named exception, pickers' option sets, a bounded preview and lookups, no licence
  for an unbounded list. The movements of a day and the transfers are paginated (plan
  `docs/superpowers/plans/2026-12-27-payments-05-my-till.md`).
  What a member can pay (`getObligations`, on the Take cash page) is a fortieth, named exception: one member's own obligations, which the
  platform answers whole; no licence for an unbounded list. The receipts are paginated, and the member or employer of each is one read
  a row, at most the page's size, because the platform names neither (PG-10; plan
  `docs/superpowers/plans/2026-12-27-payments-06-receipts.md`).
  Recording money received (`/payments/receipts/new`) offers one page of 100 accounts in use (`receivingAccounts`) and the first 500
  employers, saying so when there are more: a forty-first, named exception, pickers' option sets, no licence for an unbounded list
  (plan `docs/superpowers/plans/2026-12-27-payments-07-money-in.md`).
  Recording a member's cheque (`/payments/cheques/new`) offers, from the same page of 100 accounts, each bank account with the account of its
  branch where cheques wait (`chequeAccounts`), saying so when there are more: a forty-second, named exception, a picker's option set, no
  licence for an unbounded list. The cheques are paginated, with one member read a row (PG-12; plan
  `docs/superpowers/plans/2026-12-27-payments-08-cheques.md`).
  What a teller asked to do above their limit, on My till (`liveApprovals`: the newest 100 approved and the newest 100 waiting requests, kept to the
  session, because the platform can't be asked for one session's, PG-13), saying where to look when it may have missed some, is a forty-third, named
  exception, a lookup, no licence for an unbounded list. The requests are paginated (plan
  `docs/superpowers/plans/2026-12-27-payments-09-teller-approvals.md`).
  The requests to undo a receipt (`/payments/undo-requests`) are paginated, and each row's receipt and member are one read each, at most
  the page's size, because a request names only its receipt (PG-14; plan `docs/superpowers/plans/2026-12-27-payments-10-undoing.md`).
  The money held for a member (`/members/[memberId]/payments`, `getHeldMoney`: one amount for each branch that holds some) and what it can
  pay are a forty-fourth, named exception: one member's own bounded sets, which the platform answers whole; no licence for an unbounded
  list. Their receipts on the same tab are paginated (plan `docs/superpowers/plans/2026-12-27-payments-11-held-money.md`).
  The accounts a member is paid on, on the same tab and behind each account's page (`getMemberPayoutAccounts`: their newest 100, because
  the platform has no read of one, PG-15), are a forty-fifth, named exception: one member's own accounts and a lookup, no licence for an
  unbounded list. Every member's accounts (`/payments/payout-accounts`) are paginated, and their names are one member read a row (plan
  `docs/superpowers/plans/2026-12-27-payments-12-payout-accounts.md`).
  A member's newest 10 payouts on the same tab, with a link to all of theirs when there are more, and the accounts a waiting payout's page
  reads to say whether a file can pay it, are a forty-sixth, named exception: a bounded preview and a lookup, no licence for an unbounded
  list. The payouts (`/payments/payouts`) are paginated (plan `docs/superpowers/plans/2026-12-27-payments-13-payouts.md`).
  The Pay from picker of a new payment file (`payingAccounts` in `modules/payments/payment-files`: the accounts of one page of 100 that
  have a layout for payment files, saying so when there are more) is a forty-seventh, named exception: a picker's option set, no licence for
  an unbounded list. The payment files, the payouts that wait for one and the payouts in one are paginated (plan
  `docs/superpowers/plans/2026-12-27-payments-14-payment-files.md`).
  The account picker of a cheque (`chequeAccountChoices` in `modules/payments/written-cheques`: of one page of 100 accounts, saying so
  when there are more) and the cheque on a payout's record (`chequeOfPayout`: among the newest 100 written for its member, PG-16) are a
  forty-eighth, named exception: a picker's option set and a lookup, no licence for an unbounded list. The cheques written are paginated
  (plan `docs/superpowers/plans/2026-12-27-payments-16-cheques-written.md`).
  Accounts today on the statements page (`readCoverage` in `modules/payments/statements`: at most 10 accounts that owe a statement every
  working day, saying so when there are more, each with its newest 10 imports), its Account filter and the import form's account picker (one
  page of 100 accounts), what became of a file's lines (the totals of five pages of one) and why a file was refused (at most 100 findings,
  which the platform answers whole) are a forty-ninth, named exception: a bounded overview, option sets and one record's bounded parts, no
  licence for an unbounded list. The statements and a statement's lines are paginated (plan
  `docs/superpowers/plans/2026-12-27-payments-17-statements.md`).
  What each difference on a page is about (`withSubjects` in `modules/payments/differences`: the difference and its receipt or payout, read
  once a row, because the platform's list names no amount, PG-17) and the payment files a line may be (`filesOfAmount`: of the same account
  and amount among the newest 100) are a fiftieth, named exception: lookups and a picker's option set, no licence for an unbounded list. The
  differences are paginated (plan `docs/superpowers/plans/2026-12-27-payments-18-differences.md`).
  What a row of the unidentified money came with and whether an answer waits (two reads a row, at most the page's size, PG-18) and the
  answers on its record (the latest 10 of those the platform sends whole) are a fifty-first, named exception: lookups and one record's
  own history, no licence for an unbounded list. The list is paginated, and the form's Employer picker is the option set described above
  (plan `docs/superpowers/plans/2026-12-27-payments-19-unidentified-money.md`).
  The movement form's vaults and accounts (`modules/payments/movements`: one page of 100 vaults and one of 100 approved accounts,
  saying so when there are more) and the statement lines that may show an arrival (those of the same amount in the account's newest
  10 statements, 100 lines each) are a fifty-second, named exception: a picker's option set and a lookup, no licence for an unbounded
  list. The movements are paginated (plan `docs/superpowers/plans/2026-12-27-payments-20-bank-movements.md`).
  Check-off's Employer filter and picker (`modules/payments/check-off`: the ACTIVE employers, at most 500, saying so when there are
  more) and its layout picker (one page of 100 layouts of its kind, saying so when there are more) are a fifty-third, named exception:
  pickers' option sets, no licence for an unbounded list. The months and a month's lines are paginated (plan
  `docs/superpowers/plans/2026-12-28-payments-21-check-off.md`).
  What an employer paid (`modules/payments/check-off`, `/payments/check-off/[cycleId]/files`): the newest 5 files on a month's page,
  the newest 20 payments of the employer that a file is joined to, saying so when there are more, and a file's comparison with the list
  (one row for each of the six results) are a fifty-fourth, named exception: a preview, a picker's option set and one file's totals, no
  licence for an unbounded list. The people of a file are paginated (plan
  `docs/superpowers/plans/2026-12-28-payments-22-employer-files.md`).
  The names on a page of payment approvals (`/payments/approvals`, `modules/payments/approvals`) are one member or employer read a row, at
  most the page's size, because the platform names none. The approvals are paginated (plan
  `docs/superpowers/plans/2026-12-28-payments-23-approvals.md`).
  What was left for tomorrow today (`modules/payments/carry-forward`, `carriedToday`: one page of 100 reasons of one day) and the newest 20
  requests to end a day anyway behind Business date's own buttons (`newestOverrides`) are a fifty-fifth, named exception: lookups, no
  licence for an unbounded list. Both have a paginated list, and the names on a page of reasons are one read a row, because the platform
  names none (plan `docs/superpowers/plans/2026-12-28-payments-24-end-of-day.md`).
  The savings a teller can pay (`savingsToPay` in `modules/payments/payouts`: those among the newest 100 cash payouts that wait, saying so
  when there are more, PG-22) are a fifty-sixth, named exception: a bounded lookup, no licence for an unbounded list. The other cash
  payouts are paginated (platform #595).
  Which rules apply to each product on a page of deposit or savings products (`rulesOf` in `modules/deposits/products`: the newest 100
  versions of each, at most the page's size, because the platform's list names no rules, DG-2, DG-3) and the rules form's mapping set picker
  (one page of 100 approved sets, saying so when there are more) are a fifty-seventh, named exception: lookups and a picker's option set, no
  licence for an unbounded list. The products and a product's versions are paginated (plan
  `docs/superpowers/plans/2026-12-30-deposits-02-products.md`).
  The Product filter of the deposit and savings accounts (`productChoices` in `modules/deposits/accounts`: one page of 100 products, saying
  so when there are more) and the whole statement a person prints (`readWholeStatement`: at most ten pages of 100 movements, and beyond that
  it prints nothing and says so) are a fifty-eighth, named exception: a filter's option set and one account's paper, no licence for an unbounded
  list. The accounts, an account's movements and its statement are paginated, and the member of each row is one read, because the platform
  names none (DG-5). A member's Deposits tab is paginated too, one page number for both families (plan
  `docs/superpowers/plans/2026-12-30-deposits-03-accounts.md`).
  What can be opened for a member (`openingOptions` in `modules/deposits/accounts/opening-service.ts`: the first 20 products of each family,
  one read of the rules each, less the member deposits already held, saying so when there are more) and the monthly amount that counts now
  (`monthlyAmountNow`: among the newest 100 agreed) are a fifty-ninth, named exception: a picker's option set and a lookup, no licence for an
  unbounded list. The monthly amounts are paginated (plan `docs/superpowers/plans/2026-12-30-deposits-04-open-account.md`).
  The Member deposits and Savings tabs of an opening balance batch (`/accounting/opening-balances/[batchId]/member-deposits` and `/savings`) read
  all of the batch's own lines to compare each branch, as Members' shares does, their forms offer one page of 100 products of the family, saying
  so when there are more, and a savings account's edit page finds it on the one page of the list it was opened from (`findSavingsOpening`,
  DG-7): a sixtieth, named exception, lookups and a picker's option set, no licence for an unbounded list. The accounts are paginated (plan
  `docs/superpowers/plans/2026-12-30-deposits-05-openings.md`).
  Where the money of each withdrawal on a page is (`payoutsOf` in `modules/deposits/withdrawals`: one payout read a row, at most the page's
  size, because the platform's list has no payout state, DG-8), the newest 5 notices on a savings account's page and the people who may sign
  for a member (at most 50, which the platform answers whole) are a sixty-first, named exception: lookups, a preview and a form's choices, no
  licence for an unbounded list. The withdrawals and the notices are paginated (plan
  `docs/superpowers/plans/2026-12-30-deposits-06-withdrawals.md`).
  The accounts money can be moved to (`memberDestinations` in `modules/deposits/transfers`: one member's first 100 of each family, saying so when
  there are more) and what they owe, which the platform answers whole, are a sixty-second, named exception: a picker's option set and one
  member's own bounded set, no licence for an unbounded list. What moves money for good asks once more with `LastQuestion`, and the form
  behind it sends with its one idempotency key (plan `docs/superpowers/plans/2026-12-30-deposits-07-moving.md`).
  The savings a member can take out at the till (`savingsAtTill`: their first 10 open accounts at the till's branch, saying so when there are
  more, each with what may leave it) are a sixty-third, named exception: a picker's option set, no licence for an unbounded list. Taking
  savings out in cash is two writes, the withdrawal under the form's key and the payment under one derived from it, so a second try finishes
  the first and never takes the money twice (plan `docs/superpowers/plans/2026-12-30-deposits-08-till.md`).
  The request that waits about an account, on its record (`waitingRequest` in `modules/deposits/requests`: among the newest 100 that wait in
  its family, because the platform can't be asked for one account's, DG-9), is a sixty-fourth, named exception: a lookup, no licence for an
  unbounded list. An account's pledges and holds and the approvals (`/deposits/approvals`) are paginated (plan
  `docs/superpowers/plans/2026-12-30-deposits-09-requests.md`).
  The member's other savings accounts that a fixed or call deposit is placed from or moves to (`otherSavings` in
  `modules/deposits/terms`: of one page of 100 of the member's accounts, saying so when there are more) are a sixty-fifth, named
  exception: a picker's option set, no licence for an unbounded list. An account's terms are paginated. What ending a deposit early costs is
  always the platform's own figure (`getEarlyEnding`), shown to whoever asks and whoever approves, never worked out here (plan
  `docs/superpowers/plans/2026-12-30-deposits-10-fixed-deposits.md`).
  The standing instructions of a savings account (`modules/deposits/instructions`): how the last time of each on a page went (`lastRuns`, one
  read a row, at most the page's size), one instruction looked for among the account's newest 100 (`findInstruction`, DG-10), and the member's
  other accounts in the form and as names (`memberAccounts`: one page of 100 of each family, saying so when there are more) are a sixty-sixth,
  named exception: lookups and a picker's option set, no licence for an unbounded list. The instructions and an instruction's days are
  paginated (plan `docs/superpowers/plans/2026-12-30-deposits-11-standing-instructions.md`).
  Behind on deposits (`/deposits/behind`) is a keyset list like Behind on shares, on the same `BehindList` (`modules/members/behind`): its page
  may be empty and still have a next one, and its names are one member read a row. **A new list of members behind with something uses it too.**
  The forms of the yearly interest on member deposits (`/deposits/interest/new` and `/leaving-rates/new`) offer one page of 100 member deposit
  products, saying so when there are more, the newest 20 financial years that are over, and the newest 10 posted appropriations that set an
  amount aside for it (one read each, as the dividend form does): a sixty-seventh, named exception, pickers' option sets, no licence for an
  unbounded list. The declarations and a declaration's members are paginated (plan
  `docs/superpowers/plans/2026-12-30-deposits-13-yearly-interest.md`).
  The balances on a page of unclaimed savings (`/deposits/unclaimed`, `accountsOf` in `modules/deposits/unclaimed`) are one account read a row,
  at most the page's size, because the platform's list names none (DG-12): a sixty-eighth, named exception, a lookup, no licence for an
  unbounded list. The list is paginated (plan `docs/superpowers/plans/2026-12-30-deposits-14-unclaimed-savings.md`).
  The nominees' names on a page of refunds (`/deposits/refunds`, `nomineeNames` in `modules/deposits/leaving`) are one read a member who
  died, at most the page's size, because a refund carries only the nominee's id (DG-13): a sixty-ninth, named exception, a lookup, no licence
  for an unbounded list. The refunds and the loan offsets are paginated (plan
  `docs/superpowers/plans/2026-12-30-deposits-15-leaving.md`).
  The rules in force of each product on a page of loan products (`rulesOf` in `modules/lending/products`, one read a row, at most the page's
  size, because the platform's list names none, LG-1) and the rules form's mapping set and approval rule pickers (one page of 100 approved
  ones each, saying so when there are more) are a seventieth, named exception: lookups and pickers' option sets, no licence for an unbounded
  list. The products and a product's versions are paginated (plan `docs/superpowers/plans/2027-01-01-lending-02-products.md`).
  The Product picker of the loan calculator (`/loans/calculator`: those with rules in force on one page of 100 products, saying so when there
  are more) and the payments of one worked-out loan, which the platform answers whole, are a seventy-first, named exception: a picker's
  option set and one answer's own lines, no licence for an unbounded list (plan
  `docs/superpowers/plans/2027-01-01-lending-03-calculator.md`).
  The stages of one version of the loan approval rules (`/loans/approval-rules/[policyId]`, at most 40, which the platform answers whole)
  and those a tried loan goes through are a seventy-second, named exception: one record's own set, no licence for an unbounded list. The
  versions are paginated (plan `docs/superpowers/plans/2027-01-01-lending-04-approval-rules.md`). Every record of lending's set-up that two
  people agree on shares `modules/lending/lending-decision.ts`, `lending-acts.ts`, `ProposalDecision` and `DecisionDetails`.
  The members on a page of the register of insiders (`/loans/insiders`) are one read a row and one more for whom a relative belongs to, at
  most twice the page's size, because the platform names none, and the figure in use and the one that waits on the Core capital tab
  (`getCurrentCapital`, one row each) are a seventy-third, named exception: lookups, no licence for an unbounded list. The entries and the
  figures are paginated (plan `docs/superpowers/plans/2027-01-01-lending-05-insiders-and-capital.md`).
  The members on a page of loans (`/loans/accounts`, `/loans/late`) are one read a row, at most the page's size, because the platform names none (LG-4),
  that list's Product filter (`loanProductChoices`: one page of 100 products, saying so when there are more), the newest 5 months an
  employer paid something else, on a loan's record, and the whole statement a person prints (`readWholeLoanStatement`: at most ten pages of
  100 entries, and beyond that it prints nothing and says so) are a seventy-fourth, named exception: lookups, a filter's option set, a
  preview and one loan's paper, no licence for an unbounded list. The loans and everything in a loan's tabs are paginated (plan
  `docs/superpowers/plans/2027-01-01-lending-06-loans.md`).
  The Loans tab of an opening balance batch (`/accounting/opening-balances/[batchId]/loans`, `modules/lending/openings`) reads all of the
  batch's own lines to compare each branch, its form offers one page of 100 loan products, saying so when there are more, and a loan's edit
  page finds it on the one page of the list it was opened from (`findLoanOpening`, LG-6): a seventy-fifth, named exception, lookups and a
  picker's option set, no licence for an unbounded list. The loans are paginated (plan
  `docs/superpowers/plans/2027-01-01-lending-09-openings.md`).
  The step each loan application on a page waits at (`modules/lending/applications/application-service.ts`: one read a row, at most the
  page's size, because the platform's list names none, LG-7), the first 20 loan products of the application form with the rules of each, and
  the newest 20 applications on a member's Loans tab are a seventy-sixth, named exception: lookups, a picker's option set and a preview,
  each saying so when there are more; no licence for an unbounded list. The applications are paginated (plan
  `docs/superpowers/plans/2027-01-01-lending-10-applications.md`).
  The payouts of one application (`payoutsOfApplication` in `modules/lending/agreements`: its first 10 loans and the newest 100 payouts of
  each, LG-10) are a seventy-seventh, named exception: a lookup, no licence for an unbounded list. A loan's own payouts are paginated (plan
  `docs/superpowers/plans/2027-01-01-lending-12-agreement-payout.md`).
  What can pay a loan (`payingAccounts` in `modules/lending/offsets`: the member's first 100 accounts of each family and of shares, saying so
  when there are more, each with what is kept of it for that loan, one read of its newest 100 pledges) and the loans on a page of loan offsets
  (`offsetLoans`, one read a row, at most the page's size, LG-14) are a seventy-eighth, named exception: a picker's option set and lookups, no
  licence for an unbounded list. The offsets are paginated (plan `docs/superpowers/plans/2027-01-01-lending-15-offsets.md`).
- A context-scoped read goes through `lib/api/tenant-api.ts`'s `apiGet(path, schema)`, where
  `schema` is a snake_case zod schema defined in the domain's own `<domain>-contract.ts` (e.g.
  `modules/administration/audit/audit-contract.ts`) that transforms the wire shape to camelCase.
  A search whose criteria are personal data goes through `apiSearch(path, body, schema)`: a `POST` without an
  idempotency key, for a route the platform marks `@BodyCarriedRead` and no other.
  A page settles the result with `lib/api/load.ts`'s `load()`, which redirects on a 401 (to
  `/login`) and on a stale or missing context (to `/select-context`) and otherwise never throws;
  render its `ErrorState` on the failure branch instead of swallowing it. `lib/api/problem.ts`'s
  `describeProblem` never echoes backend response text back to the UI.
  The platform names the staff of a record beside their ids (`people`). `apiGet` keeps those names for the request
  (`lib/api/people.ts`), so a page names people with `resolveUserNames` after reading the record, and no schema holds `people`.
- Maintain accessibility: one `h1` per page, visible focus rings, labelled form fields, errors
  associated with their fields, `prefers-reduced-motion` respected, no serious/critical axe
  violations.
- Update `README.md` (and this file) when the architecture changes — e.g. swapping the mock auth
  module for a real identity provider, or changing the MUI/Tailwind boundary.
- E2E tests run against the e2e flavour of the production build (`pnpm build:e2e`, served from
  `.next-e2e/standalone/server.js`) and the standalone fake API in `e2e/fake-api/` — never add
  backend fixtures to app code. Fake-API files run under plain `node`: relative `.mts` imports, `import type` for types,
  erasable TypeScript only (no enums, namespaces, parameter properties). Add only endpoints a layer
  uses, mirroring the contract document exactly (including backend quirks). The one spec that uses
  neither the app nor the fake API is `e2e/click-helpers.spec.ts` (Playwright still starts both
  servers for it): it checks the e2e click helpers on a static page (`page.setContent`), and
  helper self-tests like it belong there, not in app specs. The guard specs in `e2e/guard/` run
  only under `playwright.guard.config.ts`, against the normal production build and no fake API.
- E2E specs run in parallel, one worker per CPU (one worker under `E2E_DEV_SERVER=1`): every test
  mints its own fake-API run (`authenticate()`, or an `e2e.<scenario>.<uuid>` bearer in fake-API
  specs) and the fake API keys all
  mutable state by run. Never share a run between tests or depend on test order. On CI a flaky test
  fails the run (one retry, `failOnFlakyTests`): fix its cause, never add retries or skip it.
- E2E waits use Playwright's defaults (5 s per assertion, 30 s per test). A longer one needs a
  stated, measured production reason in a comment (e.g. an accessibility matrix that scans a dozen
  pages); never size a wait for a dev-server compile — `playwright.config.ts`'s `E2E_DEV_SERVER=1`
  allowance is the only one.
- An E2E assertion that something is shown scopes its text, label or id query to a rendered
  container — `mainText(page, …)` / `page.getByRole('main')` (`e2e/support/admin.ts`), a dialog,
  a table — never the whole page: the production build can briefly hold a hidden copy of a page's
  content in the DOM, page-wide `getByText`/`getByLabel`/`locator` match hidden elements too, and a
  strict assertion then sees two. `getByRole` skips hidden elements. Absence checks
  (`toHaveCount(0)`) stay page-wide, where they are stricter.
- The backend's wire format is snake_case. The published OpenAPI matches it since platform #151
  (`docs/backend-gaps.md` BG-05), but the wire schemas stay hand-written per domain: don't generate
  a client from the OpenAPI without deciding to replace them. Follow
  `docs/superpowers/specs/2026-09-25-admin-prototype-parity-api-contract.md`, and where
  `docs/backend-gaps.md` records a gap as fixed, its **Backend resolution**.
- `/auth/*` responses are parsed by the zod schemas in `auth/context-contract.ts` — never trust an
  unparsed backend body.
- Gate a mutation on its code and the views the platform pairs with it (`withViews` from
  `auth/permission-views.ts`, ADR 0030). Gate what the platform checks tenant-wide
  (`requireTenantPermission`, or `requirePermission` without a branch) with `canTenantWide` /
  `canAllTenantWide` on `permissionHolder(profile)` (BG-33). A permission migration that adds a
  mutation adds its pair to that map; `e2e/fake-api-roles.spec.ts` pins it to the fake catalogue.
  The platform makes two checks of a branch action (BG-03): the route's own `@PreAuthorize` reads
  the selected context (`/auth/me`'s `permissions`, so at All branches only tenant-wide grants), and
  the service checks the code and its views on the target branch, held tenant-wide or at that
  branch (`/auth/me`'s BRANCH `branch_ids`) whichever branch is selected. Gate it with
  `canActOnBranch` (`modules/administration/branches/branch-rules.ts`, over `canActAtBranch` in
  `auth/permissions.ts`), passing the route's codes when they differ from the action's. A
  branch-scope grant counts only while its branch is ACTIVE (platform #242), so DRAFT,
  PENDING_APPROVAL and SUSPENDED branches are tenant-wide only. The branch list and the
  assignment searches are target-aware too: a branch-scoped view gets its own branches' rows, so
  say so (`SCOPED_BRANCHES_NOTE` and its kin) and never show their count as the institution's.
  Adding to your own access (assigning yourself a role or branch, granting to or re-enabling a role
  you hold) also needs `user.assign_self` tenant-wide (platform #342): gate it with
  `ownAccessBlocked`, leave the action out, and do the same for a new assign path.
- Accounting (`/accounting`) is a route-level workspace inside the tenant context: the shell selects
  its navigation from the pathname (`components/shell/workspace.ts`), `ApplicationContextModule`
  stays organisation-derived, and `/accounting` is in both `proxy.ts`'s protected prefixes and
  `auth/context-destination.ts`'s allowlist. Accounting reads follow
  `docs/superpowers/specs/2026-12-16-accounting-api-contract.md` (dates `dd-MM-yyyy`, amounts decimal
  strings, never `Number`: use `lib/accounting`). Manual journals (`/accounting/manual-journals`) are
  checked tenant-wide by the platform on every route (unlike the posted-journal and report reads,
  which are target-aware): gate them with `canTenantWide` / `canAllTenantWide`, not
  `holdsAccountingCode`, and approve a journal that names a branch only from a session selected on
  that branch. Posted journals (`/accounting/journals`) are read target-aware (`canAnywhere` on
  `journal.view`; a branch-scoped reader names one of its branches, and institution-level journals
  are tenant-wide only), but every journal mutation, the reversal included, is checked tenant-wide:
  gate Reverse with `canAllTenantWide(withViews(['journal.reverse']))`, and reverse a journal that
  names a branch only from a session selected on that branch. `holdsAccountingCode` treats only
  `journal.view` and `accounting_report.view` as target-aware. Opening balances
  (`/accounting/opening-balances`) are checked tenant-wide on every route, with no session-branch rule.
  Reports (`/accounting/reports`) are read
  target-aware on `accounting_report.view` (`canAnywhere`; a branch-scoped reader names one of its
  branches, and a branch report excludes institution-level postings).
- Home (`/home`) belongs to no module: it has no rail, and `resolveWorkspace` answers `home` for it.
  `modules/home/tenant-modules.ts` is the one list of modules, for Home and the app switcher: add a new
  module there. `openableModules` and `homeModules` take the server's holder (`permissionHolder(profile)`),
  because the client's lacks BRANCH grants. Sign-in and an organisation switch land on `/start`, which only
  redirects: never send a person to `/admin` as a default.
- Members (`/members`) is a route-level workspace too, wired as Accounting is. A **member** is a member of the
  society (`member.*`); a **membership** is a staff user's access (`membership.*`): never use one for the other.
  `member.view` is read target-aware (`canAnywhere`), and a branch-scoped reader's `branch_id` outside its
  branches is a 403, not an empty page. The Register always sends one admitted status, because the platform
  lists drafts too when none is named. No name, identity number or date of birth goes into a URL or a log line.
  Data requests (`/members/data-requests`) are checked tenant-wide on every route: gate them with `canTenantWide` /
  `canAllTenantWide`, and note that their view opens the workspace without `member.view`.
  An application's document goes through a Server Action (`addDocument`), and `next.config.ts`'s
  `serverActions.bodySizeLimit` (10.5 MB, for the largest file the platform takes, a bank statement) is the whole app's: check a
  file's size on the page too. A file is downloaded through a same-origin route on `proxyFile`
  (`lib/api/file-proxy.ts`), never previewed.
  Contract: `docs/superpowers/specs/2026-12-24-members-api-contract.md`; the platform's gaps:
  `docs/backend-member-gaps.md`.
- Shares (`/shares`) is a route-level workspace too, wired as Members is. Share products and their terms are checked
  tenant-wide: gate them with `canTenantWide` / `canAllTenantWide`. A refund of shares is never offered on any page (platform
  ADR 0064 S1): a member who leaves transfers them or uses them to pay a loan. Every share act that needs a second person has
  its own `require_maker_checker_for_share_*` setting: read it for the proposer alone, and let them approve only when it is
  known to be off or can't be read. `share_account.view` is read target-aware (`viewsShareAccounts`, `canAnywhere`): a
  branch-scoped reader gets its own branches' accounts, so say so and never add up a member's shares for them. A
  share payment and its reversal post to the ledger, only into the account's own branch: offer them with `paymentAt` and
  `reversesPaymentsOf` (`modules/shares/accounts/payment-rules.ts`), and say which branch to select otherwise. The payer is
  found by number through the member search, and only their id goes in the address. Asking for a transfer posts nothing;
  approving one posts, so it needs the account's branch selected (`modules/shares/requests/request-rules.ts`). A loan offset
  is asked on the loan (`modules/lending/offsets`) and approved on its own request page, by the loan's rules (`readOffsetApproval`). Dividends (`/shares/dividends`) are checked
  tenant-wide on every route. Work the platform does in a job (the figures, the posting) is followed with `KeepCurrent`, and an
  approver always sees the tax and what members get first (`getDividendTotals`): never offer Approve without them. The
  platform's gaps: `docs/backend-share-gaps.md`.
- Payments (`/payments`) is a route-level workspace too, wired as Shares is. File layouts are checked tenant-wide
  (`settlement_account.view`, `file_profile.manage`). A sample of a file is read in the browser and never sent, because it may
  name people: `modules/payments/file-layouts/file-layout-sample.ts` reads it by the platform's own rules, so a change to
  those (`DelimitedText`, `CsvStatementReader`, `FileLayoutRules`) is made in both. No bank or provider is named in code or in
  help text. What a person may do to a proposal in Payments comes from `proposalActs` (`modules/payments/proposal-acts.ts`),
  for every kind of proposal. An account number is typed once and only ever comes back masked. Tills
  (`/payments/tills`) are read and changed at their branch: `till.view` is target-aware (`viewsTills`, `canAnywhere`), so say when
  a reader gets their own branches only, and gate each act at the till's branch (`tillActs`). What posts to the ledger, such as
  a till's difference, also needs that branch selected. Cash between
  tills (`/payments/cash-transfers`) posts once, when whoever holds the other till counts it in, so it needs the branch it arrives
  in (`transferActs`). The count of a till is one question however many notes it has, so its rows are no reason for steps, and the
  page always says what the till should hold. Everything that waits for a decision is one list, `/payments/approvals`, which leaves out
  what the reader asked for: **a new kind of payments approval joins `PAYMENT_APPROVAL_KINDS`** in `approval-rules.ts`, with the page it
  is decided on. The platform's gaps: `docs/backend-payment-gaps.md`.
- Deposits and savings (`/deposits`) is a route-level workspace too, wired as Payments is. Its two families never mix (platform ADR 0068):
  **savings** (FOSA) can be taken out, and **member deposits** (BOSA) never can, on any page. Each family has its own tab, routes and
  permissions, all named in one place, `modules/deposits/families.ts`; nothing adds the two together. Products and their rules are checked
  tenant-wide. A product's rules in force are found by date (`currentRules`): once a later version is approved, the one still in force is
  already superseded. Accounts are read target-aware (`viewsAccounts`, `canAnywhere`): say when a reader gets their own branches only, and
  add nothing up for them. What can be used of an account is never its balance, because pledges and legal orders keep a part. A printed
  statement carries the member's number and never their name, and `readWholeStatement` is a Server Action that only reads, because paper needs
  every page. An account opens in the member's home branch and is changed at its own (`opensFor`, `changesAccount`), with no second person
  and nothing posted, so the selected branch doesn't matter beyond giving the permission. Freezing, bringing back into use and legal holds are
  asked on the account and decided on the request's own page, `requestActs`; a pledge comes and goes with its loan and is never changed here.
  What waits for a decision is one list, `/deposits/approvals`, built on `lib/approval-kinds.ts` and `ApprovalList` as Payments' is: **a new
  kind of deposits approval joins `DEPOSIT_APPROVAL_KINDS`** in `deposit-approval-rules.ts`, with the page it is decided on. The platform's gaps:
  `docs/backend-deposit-gaps.md`.
- Loans (`/loans`, code in `modules/lending`) is a route-level workspace too, wired as Deposits is. Products and their rules are checked
  tenant-wide. Nobody decides on a loan they captured, or pays out one they decided, and no setting changes that: never read a switch for
  those acts; the switches govern the set-up, waivers and the like only. An insider is known by the staff login on their entry
  (`/loans/insiders`), and the most one member may owe is the pack's share of the approved core capital (`legalSharesOf`), never a number in
  the code. No page pays a loan in cash. Loans are read target-aware (`viewsLoans`, `canAnywhere`): say when a reader gets their own branches
  only, and add nothing up for them but the late loans' totals, which are of the same branches. What is owed beside the loan itself (interest, fees, penalties) is not in its statement, so a page or a
  paper that shows one says so and lists them. Money for a loan is taken on Payments' pages and never here: a member who pays more than is due
  repays early only when the person taking the money says they asked for it, and what that changes is the platform's own answer
  (`readRepaymentOutlook`). Interest has up to six decimals: show it with `roundedMoney`. Guarantors and property can't be
  confirmed yet (`SECURITY_NOTE`), so a page that lets a person ask for them says so. A change to a running loan is an
  application of another kind (`modules/lending/changes`): a top-up or a refinance is paid out like any loan, and other dates or smaller
  payments (`reschedules(kind)`) start with no money, so a page or a paper of an application asks which it is before it speaks of paying out. An application
  (`/loans/applications`) is changed by whoever wrote it down and nobody else, and sent or withdrawn by anybody who may write one at that
  branch (`applicationActs`). The member's income is read apart (`/finances`), each reading is recorded, and it never joins another read. What a person decides
  at the open step is one page (`/loans/applications/[applicationId]/decide`, `stageToDecide`): the amount is checked first, a yes, a return or
  a refusal is final, and a check is set aside by name, never the law's. The income shown there needs its own permission, and a person without it
  may still decide. The agreement is printed from the offer with the member's number and never their name, and recorded as signed with the paper
  itself (`/sign`). A payout (`/pay-out`) posts, so it needs the application's branch selected, and who can't make it comes from the platform's
  outlook (`payer_bar`), never from a rule here. Part of what is owed beside the loan itself can be waived (`modules/lending/waivers`,
  `/loans/waivers/[waiverId]`): asked at the loan's branch, and approved with that branch selected, because it posts. What waits for a
  decision other than on a loan is one list, `/loans/approvals`, built as Deposits' is: **a new kind of loans approval joins
  `LOAN_APPROVAL_KINDS`** in `loan-approval-rules.ts`, with the page it is decided on. A loan paid from the member's own deposits, savings or
  shares (`modules/lending/offsets`) is asked on the loan and decided on the request's page in Deposits or Shares. Approving moves the loan, so
  it takes `loan.offset` and the loan's branch selected, whatever the branch of the account. What two kinds of product share is in
  `lib/rule-changes.ts` and `components/data-display` (`rule-changes-table`, `product-status`, `record-problem`). Contract: the platform's
  `lending` module; its gaps: `docs/backend-lending-gaps.md`.
- A business day ends (`/admin/business-date`) only when no blocking readiness check fails, or under a request that a second person
  approved: `dayGate` (`modules/administration/business-date/override-rules.ts`) decides what the page offers. **A new readiness check gets
  its words in `readiness-rules.ts` and the page that settles it in `readiness-links.ts`.** A missing statement, unidentified money or a
  difference past its last day may be left for tomorrow with a reason, from its own page.
- An institution that turned `payments_through_receipts` on (Settings, Payments) takes every payment as a receipt, for good. **A page that
  records a member's payment any other way asks `readReceiptsOnly` first** and sends the person to take cash or record money received
  instead, as `/shares/accounts/pay` does. An applicant has no number to be found by: start their payment from their own record.
- `ApplicationContext.branch` is nullable: `null` means All branches (institution level), not "no
  branch selected yet." Render it as `branch?.name ?? 'All branches'`, never assume a branch exists.

## Authentication rules

- All authenticated pages/routes validate the session server-side (`auth.api.getSession` via
  `auth/get-authenticated-user.ts`) — never rely solely on `proxy.ts`'s cookie-presence check.
- Never expose Keycloak access/refresh/ID tokens to Client Components or client-visible state.
- The e2e session bypass (`auth/e2e-test-mode.ts`) needs `FINAXIS_E2E_TEST_MODE=1` at runtime and,
  in a production build, the build-time `FINAXIS_E2E_BUILD` switch that `next.config.ts` inlines
  only into the `.next-e2e` build. Never widen that gate, never set `FINAXIS_E2E_BUILD` in a `.env*`
  file, never enable `experimental.allowDevelopmentBuild` (it inlines a development `NODE_ENV`
  into `next build`, the gate's other key), and keep `pnpm test:e2e:guard` (the normal build must send a bypass session to `/login`)
  after `pnpm build` in both workflows (`docs/authentication/security.md`).
- Never disable Better Auth's CSRF or origin checks (`disableCSRFCheck`/`disableOriginCheck`).
- Never use a wildcard trusted origin.
- Never persist auth tokens in local storage or session storage.
- Never accept an arbitrary, unvalidated callback or logout redirect — validate against an
  allowlist (see `auth/build-keycloak-logout-url.ts` and `config/env.server.ts`).
- All new shell/workspace routes use MUI components, per the existing MUI/Tailwind boundary
  rule above.
- The application context (module/organization/branch) stays a typed value
  (`config/application-context.ts`) — never an untyped/`any` blob.
- Profile and shell UI render only the sanitized `FinaxisUser` DTO
  (`auth/map-authenticated-user.ts`), never a raw Better Auth session or Keycloak claims object.

## Commit and pull request rules

- Every commit message and every pull request title is a Conventional Commit: `type(scope): subject`,
  imperative, lower case, no trailing full stop. Types: `feat`, `fix`, `docs`, `test`, `refactor`,
  `perf`, `build`, `ci`, `chore`. The scope names the module or area (`accounting`, `shell`, `auth`).
- Each pull request carries one commit, and only one: a detailed conventional commit whose body
  says what changed and why, what was tested and any deviation from the plan or contract, ending
  with the attribution footers. A branch that has more than one commit (review fixes, CI fixes,
  follow-ups) is rebased onto its base and squashed into that single commit, amending it rather than
  stacking fixup commits, before the PR is marked ready; push it with `--force-with-lease`.
- Every pull request that changes the UI shows screenshots of the change in its description. Commit
  the images to the `pr-screenshots` branch, never to the pull request's own branch, as
  `pr-<number>/<name>.png`, and link each one as
  `![Caption](https://github.com/kevogaba/finaxis-frontend/blob/pr-screenshots/pr-<number>/<name>.png?raw=true)`.
  Take them against the fake API's seeded data, never real data (the repository is public), and
  refresh them when the screens change.
- In a stack of pull requests, rebase each one onto the squashed tip of the PR below it, so every PR
  stays one commit on top of its base.
