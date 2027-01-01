# Finaxis Web

The production frontend foundation for **Finaxis**, a modern SACCO core banking and
enterprise financial platform.

This repository establishes the project's frontend foundation — tooling, theming, real Keycloak
authentication, server-side organisation/branch context selection, and an authenticated shell
(Administration, Profile) — so future feature work has a clean, consistent base to build on. It
does not yet implement domain modules or business workflows beyond the authentication, context,
and shell flows described below.

## Technology stack

- [Next.js](https://nextjs.org) (App Router, Turbopack, React 19, TypeScript, strict mode)
- [Material UI](https://mui.com) for components, theming, and design tokens
- [Tailwind CSS v4](https://tailwindcss.com) for layout composition only (grid/flex/spacing)
- [React Hook Form](https://react-hook-form.com) + [Zod](https://zod.dev) for form state and validation
- [libphonenumber-js](https://gitlab.com/catamphetamine/libphonenumber-js) for phone numbers: `PhoneField` reads them, `lib/phone.ts` checks them, and every one is sent as E.164
- [Vitest](https://vitest.dev) + [React Testing Library](https://testing-library.com/react) for unit/component tests
- [Playwright](https://playwright.dev) + [axe-core](https://github.com/dequelabs/axe-core) for end-to-end and accessibility tests
- ESLint (flat config) + Prettier

## Prerequisites

- Node.js `>=26.15.0` (see `.nvmrc` / `.node-version` — 26 is the current LTS line)
- pnpm `11.13.1` (pinned via `packageManager` in `package.json`; enable with `corepack enable`)

## Installation

```bash
pnpm install
```

## Local development

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) — the root route redirects to `/login`.

## Available scripts

| Script                         | Purpose                                                           |
| ------------------------------ | ----------------------------------------------------------------- |
| `pnpm dev`                     | Start the Turbopack dev server                                    |
| `pnpm build`                   | Production build                                                  |
| `pnpm start`                   | Serve the production build                                        |
| `pnpm lint` / `lint:fix`       | ESLint (flat config), zero warnings allowed                       |
| `pnpm typecheck`               | `tsc --noEmit`                                                    |
| `pnpm format` / `format:check` | Prettier                                                          |
| `pnpm test` / `test:run`       | Vitest (watch / single run)                                       |
| `pnpm test:coverage`           | Vitest with V8 coverage                                           |
| `pnpm test:e2e`                | Build the e2e flavour, then run Playwright (Keycloak-independent) |
| `pnpm test:e2e:ui`             | Build the e2e flavour, then Playwright UI mode                    |
| `pnpm build:e2e`               | Production build with the e2e switch, into `.next-e2e/`           |
| `pnpm test:e2e:guard`          | Check the normal production build ignores the e2e bypass          |
| `pnpm test:e2e:keycloak`       | Real-Keycloak smoke test (manual; requires a live local Keycloak) |
| `pnpm fake-api`                | Run the E2E fake backend alone (port 3199)                        |
| `pnpm check`                   | format:check + lint + typecheck + unit tests                      |
| `pnpm verify`                  | `check` + coverage + build (full pre-merge gate)                  |

## Git hooks and linting

[Husky](https://typicode.github.io/husky/) + [lint-staged](https://github.com/lint-staged/lint-staged)
run automatically (installed via `pnpm install`'s `prepare` script — no manual setup needed):

- **pre-commit**: `prettier --write` on the staged files, then `pnpm lint`, `pnpm typecheck` and
  `pnpm test:run` on the whole tree: each check runs once. There is no pre-push hook. The
  production build, the coverage thresholds and `pnpm test:e2e` are CI's job (they are slower);
  run `pnpm verify` or `pnpm test:e2e` locally when you want them.

ESLint layers `typescript-eslint`'s `strictTypeChecked` + `stylisticTypeChecked` presets and
`eslint-plugin-jsx-a11y`'s `strict` rules on top of `eslint-config-next` — all official preset
configs, chosen for a multi-contributor codebase where the type checker catching a bug beats a
reviewer catching it. The one hand-written rule is a `no-restricted-syntax` guard against a dotted
palette path in `color` (`color="text.secondary"`) on `Typography`, `Box`, `Stack`, `Grid`,
`DialogContentText` and `TruncatedText`, which MUI v9 silently ignores; write
`sx={{ color: 'text.secondary' }}` (`TruncatedText`: `color="textSecondary"`). MUI `Link` still
honours a dotted `color`.

## Testing

- **Unit/component**: `pnpm test:run` (or `pnpm test:coverage` for coverage). Tests live next to
  the code they cover (e.g. `components/auth/continue-with-keycloak-button.test.tsx`) and query
  the DOM by role and accessible name rather than implementation details.
- **End-to-end**: `pnpm test:e2e` builds the e2e flavour of the production build
  (`pnpm build:e2e`: `FINAXIS_E2E_BUILD=1`, written to `.next-e2e/`), then runs Playwright, which
  starts two servers: the standalone fake platform API (`e2e/fake-api/`, plain `node` with type
  stripping, zero dependencies) and that build's standalone `server.js` pointed at it, bound to
  `127.0.0.1:3100`. The suite therefore tests what ships: production React, minified bundles, the
  production CSP. The app server is never reused: if port 3100 is taken (a forgotten `pnpm dev`),
  the run refuses to start; locally a fake API already on 3199 is reused. After an app change,
  `pnpm test:e2e` rebuilds; `pnpm exec playwright test` alone runs against the existing
  `.next-e2e/` (and says to run `pnpm build:e2e` when there is none). To write a spec against
  `next dev` without rebuilding after each edit, run `E2E_DEV_SERVER=1 pnpm exec playwright test`
  with the spec's path; CI never does. That mode runs one worker with longer waits
  (120 s per test, 45 s per assertion), as `next dev` compiles each route on its first visit. Never set `FINAXIS_E2E_BUILD` in a `.env*` file: every
  `pnpm build` would become an e2e build. The session bypass the specs sign in through, and the guard that keeps
  it out of every normal build (`pnpm test:e2e:guard`), are described in
  `docs/authentication/security.md`. Tests that need
  a signed-in session call `authenticate(context, testInfo, scenario)` from
  `e2e/support/auth.ts`, which gives each test its own scenario-seeded fake backend; unauthenticated and fake-API smoke specs don't.
  Waits use Playwright's defaults (5 s per assertion, 30 s per test); the few longer ones (three
  accessibility matrices that scan many pages) state their measured reason beside them.
  `e2e/click-helpers.spec.ts` uses neither the app nor the fake API (it checks the click helpers
  on a static page, `page.setContent`), but Playwright still starts both servers for it, so an
  app start-up failure blocks it too.
  The fake mirrors the real API's wire behaviour (snake_case, problem+json, context tokens, permissions — see
  `docs/superpowers/specs/2026-09-25-admin-prototype-parity-api-contract.md`). Run it alone with
  `pnpm fake-api`. Chromium is the required project; install it once with
  `pnpm exec playwright install chromium`. This suite never talks to a real Keycloak or backend.
  The e2e helper `clickMuiOption` (`e2e/support/auth.ts`) clicks an option in a single-choice MUI
  menu once the menu has finished growing in, then waits for it to close; `clickInMuiPopover`
  clicks inside a MUI popover (the bell, the app switcher) once it has finished growing in.
- **Real-Keycloak smoke test**: `pnpm test:e2e:keycloak` (`e2e/keycloak-smoke.spec.ts`,
  `playwright.keycloak.config.ts`). A separate, manually invoked test that requires a live local
  Keycloak + Postgres (e.g. `docker compose up -d postgres keycloak` in the platform repo) and
  the local `finaxis` realm's `local.admin` user. It exercises one genuine browser round trip —
  login redirect, Keycloak's hosted login form, the authenticated shell, sign-out through
  Keycloak's logout confirmation page, and a truly cleared session — and skips (rather than
  fails) with an actionable message if Keycloak isn't reachable on `:8080`. See
  `docs/authentication/security.md` for what running it for real uncovered.
- **Running the end-to-end suite as CI does**: after `pnpm build`, CI installs the Chromium build
  `@playwright/test` pins (`pnpm exec playwright install --with-deps chromium`), runs the guard
  (`pnpm test:e2e:guard`), builds the e2e flavour (`pnpm build:e2e`) and runs
  `pnpm exec playwright test` headless, which is Playwright's `chromium-headless-shell`, with
  `CI=true`: servers never reused, and one retry — it tells a flaky test from a hard failure and
  records a trace and a video (the only video recorded), and a test that needed it fails the run
  (`failOnFlakyTests`). A flaky test's recorded retry is the run that passed; its failed first
  attempt keeps the error, a screenshot and an ARIA snapshot. Locally there is no retry, so a
  failure keeps those three; add `--trace retain-on-failure` for a trace with a screencast. Locally and on CI the suite runs one worker per CPU against the production
  build (`--workers=N` lowers it on a machine with many CPUs); with `E2E_DEV_SERVER=1` it runs one
  worker, as `next dev` compiles on demand.
  Another Chromium (an older installed build, or a full Chrome through `channel` or
  `executablePath`) lays out buttons and text a few pixels differently, so a layout-sensitive test
  can pass there and fail on CI. To see what CI sees, install the pinned build and run
  `CI=true pnpm test:e2e <spec> --retries=0` with ports 3100 and 3199 free. With
  `E2E_DEV_SERVER=1`, `next dev` refuses to start while another dev server of the same checkout runs, and names its PID: stop that process
  (stopping `pnpm` alone can leave its `next-server` child running). A `.next/dev/lock` left by a
  server that has exited is ignored on Linux and macOS.

## Theme architecture

A single Material UI theme (`theme/create-finaxis-theme.ts`) defines both the light and dark
Finaxis color schemes via `colorSchemes` + `cssVariables` (prefix `finaxis`, selector `class`).
`InitColorSchemeScript` (in `app/layout.tsx`) applies the persisted scheme class before hydration
to avoid an SSR flash, and the `ThemeModeToggle` component reads/writes it through MUI's
`useColorScheme` hook — no custom theme context or storage was written.

`theme/tokens.ts` is the single source of raw token values (`LIGHT`, `DARK`, the scheme-independent
`BRAND` navy tones, `MARK_GRADIENT`); `create-finaxis-theme.ts` maps them into the palette and
component overrides. Tokens outside MUI's standard palette (brand, surfaces, status, avatar,
focus) are typed via module augmentation in `theme/theme.types.ts` and consumed as ordinary
palette paths, e.g. `sx={{ color: 'brand.onNavy' }}`. `theme/tokens.test.ts` (with
`theme/contrast.ts`) gates every text pair at WCAG AA 4.5:1 and non-text pairs at 3:1.

## MUI and Tailwind responsibility boundary

- **MUI owns**: component visuals, semantic color, typography, form styling, focus states,
  border radii, status/alert presentation, interactive states.
- **Tailwind owns**: responsive layout, flex/grid, gap, width/height, visibility, positioning,
  page-level composition. Tailwind utilities never override MUI component internals.
- CSS cascade layers (`@layer theme, base, mui, components, utilities`) plus
  `enableCssLayer: true` on `AppRouterCacheProvider` keep the two systems from fighting over
  specificity.
- `app/globals.css` also bridges MUI's generated `--finaxis-*` CSS variables into Tailwind's
  `@theme` (e.g. `--color-primary: var(--finaxis-palette-primary-main)`), so layout-only utility
  classes like `bg-primary` stay in sync with the Finaxis theme instead of duplicating raw colors.

## Directory structure

```
app/
├── (public)/login/page.tsx  # Split-screen login page (Better Auth Keycloak sign-in)
├── (authenticated)/          # Server-guarded routes: layout.tsx validates session + context
│   ├── layout.tsx             # Authoritative auth guard for /home, /start, /admin, /accounting,
│   │                            # /members, /shares, /payments, /deposits, /loans,
│   │                            # /profile, /platform-admin
│   ├── home/page.tsx          # Home: the greeting and the modules the person can open
│   ├── start/page.tsx         # Where sign-in and an organisation switch land: it only redirects
│   ├── admin/                 # Overview, Approval queue, Users & access, Branches, Roles &
│   │                            # permissions, Settings, Business date, and Audit trail pages
│   │   ├── layout.tsx           # Redirects a platform context to /platform-admin
│   │   ├── page.tsx             # Overview: business date, pending approvals, operational readiness
│   │   │                          # and recent activity, each card in its own Suspense boundary
│   │   ├── approvals/           # Approval queue: User onboarding and Branch activation tabs
│   │   │                          # ((queue)/), and the user and branch approval pages with the
│   │   │                          # decision bar (users/[userId]/, branches/[branchId]/)
│   │   ├── business-date/page.tsx # Current date/status hero, close-of-business actions, history
│   │   ├── audit/page.tsx       # Audit trail: entity/action/date filters, pagination, an event
│   │   │                          # detail drawer with before/after JSON
│   │   ├── branches/            # Branch directory (search, status/type filters, sortable headers),
│   │   │                          # create draft (new/), and the record ([branchId]/(record)/: hero +
│   │   │                          # lifecycle actions; Overview, Users, and Audit tabs; edit/ beside it)
│   │   ├── roles/               # Role directory (search, status/type filters, sortable headers),
│   │   │                          # create (new/), and the record ([roleId]/(record)/: hero + Edit and
│   │   │                          # Activate/Deactivate; Overview, Permissions, Assignments, and
│   │   │                          # Audit tabs; edit/ beside it)
│   │   ├── settings/            # (tabs): the settings by subject, and the requests to turn a
│   │   │                          # second-person check off; requests/[requestId] decides on one
│   │   └── users/               # Users & access: directory (search, user and membership status
│   │                              # filters), the Invite user wizard (new/), and the record
│   │                              # ([userId]/: hero membership lifecycle; Overview, Roles &
│   │                              # access, Branch assignments and Audit tabs)
│   ├── shares/                # Shares workspace (tenant contexts): the members' share accounts
│   │                            # (accounts/, with an account's Overview and Statement), what waits for a
│   │                            # decision (requests/: transfers, reversals, loan offsets), who is behind with
│   │                            # their compulsory shares (behind/), the dividends
│   │                            # (dividends/) and the share products (products/), a product's versions
│   │                            # and their terms
│   ├── payments/              # Payments workspace (tenant contexts): a teller's own till (till/), the
│   │                            # tills and vaults and the cash between them ((cash)/, two tabs), the
│   │                            # bank accounts and mobile money floats (accounts/) and how each bank and employer lays out its files
│   │                            # (file-layouts/), two tabs under one header ((set-up)/)
│   ├── deposits/              # Deposits and savings workspace (tenant contexts): the members' accounts
│   │                            # (accounts/, with an account's Overview, Statement and Monthly amount,
│   │                            # and new/ to open one) and the products
│   │                            # (products/), each with a tab for each family, a product's rules and its versions
│   ├── loans/                 # Loans workspace (tenant contexts): applications for a loan (applications/,
│   │                            # what is decided on one, decide/, its offer, signing and payout),
│   │                            # the members' loans (accounts/, with a
│   │                            # loan's tabs, its statement and what would clear it), the late ones
│   │                            # (late/), the loan products (products/), a
│   │                            # product's rules and its versions, the calculator (calculator/), and
│   │                            # who decides on which loans (approval-rules/),
│   │                            # insiders and core capital ((insiders-and-capital)/)
│   ├── members/               # Members workspace (tenant contexts): the Register of admitted members
│   │                            # (page.tsx), the search (find/, whose criterion is never in the URL) and a
│   │                            # member's record, read only ([memberId]/(record)/: Overview,
│   │                            # addresses/, identity/, related-parties/, employment/,
│   │                            # signatories/, signs-for/, documents/, consents/), its applications/ (the drafts, and
│   │                            # new/) and a draft's sections, one form page each
│   │                            # ([memberId]/edit/), consents/new/, data-requests/new/, and the lists
│   │                            # and records of data-requests/. layout.tsx redirects a platform context and
│   │                            # shows a forbidden state without member.view
│   ├── accounting/            # Accounting workspace (tenant contexts): overview, the chart of
│   │                            # accounts (accounts/: cursor-paginated list, record, create, edit)
│   │                            # and the fiscal calendar (fiscal/: years, year record with the year-end
│   │                            # close preview, period record
│   │                            # with close requests and evidence, create year, add period),
│   │                            # manual journals (manual-journals/: keyset list, record with
│   │                            # revisions, create and edit-draft wizard) and the approvals list
│   │                            # (approvals/: every kind in one, filtered by kind), and posted journals: the keyset search inside a required
│   │                            # date window (journals/), the entry-number jump (journals/find/) and the
│   │                            # record with its lines, lineage and Reverse ([journalId]/), and opening
│   │                            # balances (opening-balances/: list, record, and lines/, the table editor
│   │                            # over the whole set, import/, the CSV import, and the members' shares,
│   │                            # deposits, savings and loans that make up its lines); each
│   │                            # slice adds its pages. layout.tsx redirects a platform context
│   │                            # and shows a forbidden state without an accounting view permission
│   │                            # reports/ (slice 6, read side): the hub, the trial balance, the account
│   │                            # roll-up, the balance sheet, the income statement, the cash flow statement,
│   │                            # changes in equity and the account ledger
│   │                            # (ledger/[accountId]/: one sealed cursor in the URL, no trail)
│   │                            # exchange-rates/: the reference rates (list, propose up to 100, record
│   │                            # with approve, reject and withdraw), and tolerances/ (the band a
│   │                            # journal's rate must stay in: list, propose, record with retire)
│   │                            # accounts/templates/: chart templates (on offer, preview, request, and
│   │                            # a request's record with approve, reject and withdraw)
│   │                            # appropriations/: surplus appropriation (list, record with submit,
│   │                            # cancel, approve, reject and reverse, create in two
│   │                            # steps, edit/[section]/ for one part of a draft)
│   │                            # mapping-sets/: account mapping sets (list, record, create or copy,
│   │                            # edit a draft)
│   │                            # posting-rules/: posting rules (list, record with its versions, create a
│   │                            # rule) and versions (record, create or copy, edit, submit,
│   │                            # preview), and the dry run of an event on a date (dry-run/)
│   ├── platform-admin/         # Platform workspace, gated to the platform organisation's context
│   │   ├── layout.tsx           # Redirects tenant contexts away; requires platform-admin module
│   │   ├── tenants/             # SACCO institutions: directory (search, status/country/created
│   │   │                          # filters, sortable headers), create wizard (new/), the record
│   │   │                          # ([tenantId]/(record)/: hero lifecycle; Overview, Provisioning,
│   │   │                          # Branches, Users and Settings tabs, with the platform checker's
│   │   │                          # actions),
│   │   │                          # amend ([tenantId]/amend/), and the
│   │   │                          # branch record, branch draft and user record (branches/
│   │   │                          # [branchId]/, branches/new/, users/[userId]/ under [tenantId]/)
│   │   └── users/               # Users: every account across institutions (search, status and
│   │                              # institution filters, sortable headers), and an account's record
│   │                              # ([userId]/: institutions, phone, last sign-in, edit profile)
│   └── profile/                # Account profile: layout.tsx (hero + tabs) and the Overview,
│                                # Contexts, Roles & permissions, Security and Activity tabs
├── api/auth/                 # Better Auth route handlers (`[...all]`, `logout`)
├── api/context/               # Same-origin context discovery/selection routes
├── api/tenant/users/          # Same-origin user search for UserPicker (first page only), and the
│                                # Invite user wizard's email check (invite-check/)
├── globals.css               # CSS layers, Tailwind import, MUI/Tailwind bridge, restrained defaults
├── layout.tsx                 # Root layout: fonts, AppRouterCacheProvider, AppProviders
├── loading.tsx / not-found.tsx
├── error.tsx                  # Root error boundary: shows only the digest, never a server message
└── icon.tsx                   # Generated favicon (temporary Finaxis mark)
auth/
├── auth.ts / auth-client.ts  # Better Auth server instance + browser client (keycloak() plugin)
├── auth.types.ts
├── get-authenticated-user.ts  # Server-side session validation used by route guards
├── map-authenticated-user.ts  # Raw session/claims -> sanitized `FinaxisUser` DTO
├── context-service.ts        # Server-only backend discovery/selection/profile calls
├── context-cookie.ts          # HttpOnly context token cookie (never sent to the browser)
├── context-browser-dto.ts     # Whitelisted/camelCased context shapes exposed to the browser
├── context-contract.ts        # Zod schemas parsing every `/auth/*` response (wire shapes)
├── context-destination.ts     # Prefix-allow-listed post-selection `next` destination
├── context-selection-redirect.ts # Builds the `/select-context?next=` redirect from proxy.ts's header
└── build-keycloak-logout-url.ts
config/
├── application-context.ts    # Typed module/organisation/branch context value
└── env.server.ts              # Validated server environment variables
lib/
├── api/                        # Context-scoped backend reads and mutations: tenant-api.ts's
│                                # `apiGet`/`apiPost`/`apiPut`/`apiPatch`/`apiDelete`, the Server
│                                # Action pipeline (action-result.ts's `runServerAction`), paging
│                                # (paging.ts), wire schemas (wire.ts), problem mapping and
│                                # `load()` (problem.ts, load.ts), named guard copy
│                                # (explain-action-result.ts's `explain`), bounded
│                                # name/branch/role lookups (lookups.ts), URL query-string
│                                # helpers (query-string.ts's `toQueryString`/`toSearchParams`/
│                                # `hrefWith`), and the URL sort allow-list (list-sort.ts's
│                                # `parseListSort`/`sortQuery`)
├── apply-field-errors.ts        # Server Action `fieldErrors` → React Hook Form field errors
├── business-date.ts             # `dd-MM-yyyy` business date parsing/compare/convert
                                   # (`businessDateDay`, `isoToBusinessDate`, `nextBusinessDateIso`)
└── format.ts                    # Shared display formatting: `formatInstant` (organisation
                                   # timezone, else UTC with a label), `shortId`,
                                   # `formatBusinessDate` (short/long, no timezone shift)
modules/
├── administration/            # Administration module + navigation registration; business-date/
│                                # holds the business date contract, service, rules, and Server
│                                # Actions (modules/administration/business-date/); audit/ holds
│                                # the audit trail's contract, query parsing, service, vocabulary,
│                                # and the record kit's RecordAuditTab/AuditViewToggle/
│                                # audit-rows.ts (modules/administration/audit/); branches/ holds
│                                # the branch contract, list query, lifecycle rules, service,
│                                # Server Actions, and components (modules/administration/branches/);
│                                # roles/ holds the role, permission-catalogue and role-assignment
│                                # contract, list query, rules, service, Server Actions, and
│                                # components (modules/administration/roles/); users/ holds the
│                                # users and membership contract, directory query, onboarding and
│                                # action rules, service, membership Server Actions, user search
│                                # for pickers, the Invite user wizard's rules, schema, email
│                                # check and Server Action, and components
│                                # (modules/administration/users/);
│                                # settings/ holds the settings catalogue's contract, rules,
│                                # service and Server Actions (modules/administration/settings/);
│                                # approvals/ holds the approval queue's contract, rules, copy,
│                                # control checks, bell arithmetic, service, guards, decision
│                                # actions and components (modules/administration/approvals/);
│                                # overview/ holds the overview's readiness rules, card rules, reads
│                                # and cards (modules/administration/overview/)
├── shares/                    # Shares module: access check, navigation, accounts/ (contract, query,
│                                # rules, service, tables, payments and their reversal), requests/ (transfers, reversals and
│                                # loan offsets), buildup/ (who is behind, and nominees' parts),
│                                # dividends/ (from the declaration to the payout),
│                                # openings/ (members' opening shares) and
│                                # products/ (contract, schemas, rules, service, Server Actions, forms)
├── payments/                  # Payments module: access check, navigation, what a person may do to a
│                                # proposal (proposal-acts.ts), tills/ (contract, rules, forms, service and
│                                # Server Actions), my-till/ (the holder's day and count),
│                                # transfers/ (cash between tills), accounts/ (bank accounts and floats) and
│                                # file-layouts/ (contract, form rules, the reader of a sample, which stays
│                                # in the browser, Server Actions and the form)
├── deposits/                  # Deposits module: access check, navigation, what differs between the two
│                                # families (families.ts), accounts/ (contract, query, rules, service, the
│                                # statement on paper, the forms that open and change an account), openings/ (what members'
│                                # deposits and savings held when the society moved in) and products/ (contract, rules in
│                                # words, form schemas, service, Server Actions and the forms)
├── lending/                   # Loans module: access check, navigation, applications/ (what a member asks for,
│                                # its route, checks and papers), agreements/ (the offer, its paper,
│                                # the signing and the payout), changes/ (what a running loan can
│                                # be changed to, and starting new payments), loans/ (contract, query, rules in
│                                # words, service, tables and papers), openings/ (the loans that ran when the
│                                # society moved in) and products/ (contract, rules in
│                                # words, form schemas, service, Server Actions and the forms)
├── members/                   # Members module (the society's members, not staff memberships): access
│                                # check, navigation, register/ (contract, query, rules, service,
│                                # table), find/ (the search's criterion, read-only Server Action
│                                # and form), record/ (contract, rules, service and the record's
│                                # tables) and applications/ (who may change a draft, the forms'
│                                # schemas and Server Actions, and their shared parts), consent/
│                                # (what a member agrees to), changes/ (what is proposed to change
│                                # on a record, and the second person) and data-requests/ (what they ask
│                                # about their own data); wire
│                                # contract in
│                                # docs/superpowers/specs/2026-12-24-members-api-contract.md
├── accounting/                # Accounting module: access check, capabilities summary,
│                                # navigation, the chart of accounts (chart/), the fiscal calendar
│                                # (fiscal/) and posted journals (posted-journals/: contract, query,
│                                # service, rules, the reversal's Server Action, components), with the
│                                # shared reference data, and reports (reports/: contract, query, service,
│                                # rules, URL helpers and the statement, roll-up, ledger and balance
│                                # components; slice 6, read side), opening balances
│                                # (opening-balances/: contract, query, service, rules, actions, the
│                                # line editor's arithmetic and components, and opening-detail*, what the
│                                # shares, deposits, savings and loans of members share there), the reference exchange
│                                # rates and their tolerances (exchange-rates/), the period-end FX
│                                # revaluation (fx-revaluations/), the balance-watch thresholds
│                                # (balance-watch/), account classification to reporting lines
│                                # (classification/), chart templates and their adoption
│                                # (chart-templates/), surplus appropriation
│                                # (appropriations/), account mapping sets (mapping-sets/: the 20
│                                # account roles, contract, rules, actions) and posting rules
│                                # (posting-rules/: version windows, leg shape, forms, actions, and the
│                                # preview's and dry run's simulation)
│                                # (modules/accounting/); wire contract in
│                                # docs/superpowers/specs/2026-12-16-accounting-api-contract.md
├── platform-administration/   # Platform module + navigation; tenants/ holds the institution
│                                # contract, directory query, lifecycle rules, service, Server
│                                # Actions, and components (modules/platform-administration/tenants/);
│                                # branches/, users/ and overview/ hold an institution's branch and
│                                # user reads, the global account actions and rules, and the
│                                # overview's counts (layer 17); checker/ holds the platform
│                                # checker's window rules, reads, Server Actions and row actions
│                                # (BG-02)
└── profile/                   # Account profile: profile-rules, the cached profile-service, and
                                 # the tab components (modules/profile/components/)
components/
├── auth/                     # Keycloak sign-in button, login status alert
├── branding/                  # FinaxisLogo, ProductFeature
├── context/                    # Shared organisation/branch selection: ContextSelectionPage,
│                                # ContextSelectionForm, useContextSelection, context-api,
│                                # PaginationControls
├── data-display/               # Reusable list and record building blocks: ListToolbar
│                                # (search/select/datetime, plus extra controls as children, e.g.
│                                # the audit trail's actor picker), TablePaginationBar,
│                                # StatusChip, DescriptionList, TruncatedText, EmptyState,
│                                # ErrorState, useListNavigation; the record kit (layer 07b)
│                                # RecordHero, RecordTabs (link tabs as nested routes),
│                                # CopyIdButton, ForbiddenState,
│                                # ConfirmDialog; SectionCard and ReasonDialog (07);
│                                # AssignmentDrawer (08); focusRecordTitle (09); WizardForm and
│                                # its Stepper theme (16); KpiTile (17); the page kit
│                                # (docs/ui-patterns.md): HeaderActions, SectionHeaderActions,
│                                # PageStack, TabContent, PageSkeleton, RouteSkeleton
├── navigation/                 # next/link client re-export (Next.js 16 RSC boundary workaround)
├── providers/                  # AppProviders (ThemeProvider/CssBaseline), ThemeModeToggle, ToastProvider
└── shell/                      # AppShell, header, drawer, context switcher dialog, app switcher,
                                 # user menu, workspace navigation, tenant-/platform-notifications
                                 # (app-bar slots, spec §8: each bell counts what its caller
                                 # could approve, from the platform's count routes, BG-22) and
                                 # NotificationsMenu
theme/
├── tokens.ts                   # Raw token values (LIGHT/DARK/BRAND) — the source of truth
├── create-finaxis-theme.ts   # Single theme, light/dark colorSchemes, component defaults
├── theme.types.ts              # Palette module augmentation (brand.*, status.*, … tokens)
├── contrast.ts                 # WCAG contrast ratio, used by the tokens.test.ts gate
└── index.ts                    # Public exports
proxy.ts                        # Optimistic cookie-presence redirect (not a trust boundary);
                                 # forwards the requested pathname so context selection can return
                                 # the user to it afterwards
test/                           # Vitest setup, renderWithProviders, ownStyle (an element's own CSS)
e2e/
├── fake-api/                   # Standalone fake backend (plain Node, `.mts`; `routes/` handlers,
│                                # `scenarios.mts` seed data, `state.mts` run state, `ledger.mts` the
│                                # run's posted ledger (the seeded entries, the manual approvals' and
│                                # the reversals' postings, the lineage wire),
│                                # `idempotency.mts`'s `sendIdempotent` (Idempotency-Key replay/
│                                # reuse), `audit-log.mts`'s `recordAuditEvent`, `routes/reports.mts` the
│                                # report reads derived from the run's ledger, and `report-cursor.mts` the
│                                # sealed ledger cursor: HMAC, 30-minute expiry, bound to the caller)
├── support/                     # Shared spec helpers (`auth.ts`, `admin.ts`, `fake-api.ts`)
└── *.spec.ts                    # Playwright specs
docs/authentication/            # Architecture, Keycloak setup, security, session-model docs
docs/deployment.md               # VPS/Coolify deployment
Dockerfile                      # Multi-stage build for the standalone Next.js output
.github/workflows/ci.yml
```

## Authentication

Real Keycloak OIDC authentication via [Better Auth](https://better-auth.com), running
stateless (no application auth database) — see `docs/authentication/architecture.md` for the
full sequence and `docs/authentication/stateless-sessions.md` for the session model and its
trade-offs.

- The login page's single action starts a Better Auth Generic OAuth (`keycloak()` provider)
  Authorization Code + PKCE flow through same-origin `/api/auth/*` routes — the browser never
  calls Keycloak directly.
- `app/(authenticated)/layout.tsx` is the authoritative, server-validated guard for `/admin` and
  `/profile`; `proxy.ts` only does an optimistic, cookie-presence redirect.
- Logout (`components/shell/user-menu.tsx`) is a real `<form method="POST">` submit to
  `/api/auth/logout`, which clears the local session and redirects the browser to Keycloak's
  RP-initiated logout endpoint — see `docs/authentication/security.md` for why it can't include
  `id_token_hint` in this Better Auth version.
- `docs/authentication/keycloak.md` documents the required Keycloak client settings.

## Deployment

Server-rendered only — no static export (see `docs/deployment.md` for why and how). The
`Dockerfile` builds a `next.config.ts`-standalone-output image for deployment to a VPS via
[Coolify](https://coolify.io); `docs/deployment.md` covers the full setup, required environment
variables, and the Redis-backed rate limiter needed once more than one instance runs.

## Current limitations

- Server-side organisation and branch discovery and selection are wired through `/select-context`
  before the authenticated shell renders. The selected backend context token is persisted only in
  an HttpOnly cookie; browser route responses contain status-safe data and never expose the token.
- A multi-branch member can choose "All branches (institution level)" instead of a single branch;
  sign-in still picks a single-branch member's one branch, and the context dialog then offers them
  All branches too (it clears the branch with `select-branch` `{"branch_id": null}`, BG-03);
  the header and app shell footer render `branch?.name ?? 'All branches'` for that nullable-branch
  context (AGENTS.md), and the profile page renders the same nullable selected branch as "All
  branches (institution level)".
- The app bar's context button (`components/shell/context-switcher-dialog.tsx`) re-runs the same
  organisation/branch selection in a dialog, so a signed-in user can switch organisation or branch,
  or drop to All branches, at any time. A same-organisation branch switch refreshes in place; an
  organisation change also navigates to `/start` or, for the platform, `/platform-admin`. Picking an organisation, the current one included, always re-POSTs
  select-organisation, because the context cookie is shared across tabs and may no longer match
  what this tab shows; that POST resets the branch, so closing the dialog at the branch step lands
  at All branches, or at the one branch it pinned. Choosing All branches always clears the branch.
- Home (`/home`, `modules/home/`) greets the person, says which branch and institution they work in,
  and shows a card for each module they can open, with the work waiting for them. It never names
  their roles. A card opens its module, and its arrow shows quick links. Modules they can't open are
  left out. Someone in the platform organisation also gets a Platform administration card, and
  someone with no permissions is told what to ask for.
  - `modules/home/tenant-modules.ts` is the one list of modules, for Home and the app switcher. A new
    module is added there, in the shell's `NAVIGATION` (`components/shell/app-shell.tsx`) and in
    `resolveWorkspace` (`components/shell/workspace.ts`).
  - The switcher offers a module when any page of it opens. Home gives Administration a card only for
    a page beyond Branches, Business date and Business calendar, unless it is the only module.
  - `/start` decides where sign-in lands: the platform workspace in a platform context, the module
    itself for someone with one module and no platform access, and Home for everyone else.
- Accounting is a route-level workspace inside the tenant context, not a third context module: the
  shell picks its navigation from the pathname (`components/shell/workspace.ts`), and the switcher's
  Accounting tile (shown with any accounting view permission) just navigates to `/accounting`. Members
  (`/members`, shown with `member.view` or `employer.view` held anywhere, or `data_subject_request.view`
  held tenant-wide), Shares (`/shares`, shown with `share_account.view` held at any branch, or
  `dividend.view` or `share_product.view` held tenant-wide), Payments (`/payments`, shown with
  `till.view` held at any branch, or `settlement_account.view` held tenant-wide), Deposits and savings
  (`/deposits`, shown with `savings.view` or `bosa_deposit.view` held at any branch, or
  `savings_product.view` or `bosa_product.view` held tenant-wide) and Loans (`/loans`, shown with
  `loan.view` held at any branch, or `loan_product.view`, `loan_policy.view`, `loan_insider.view` or
  `core_capital.view` held tenant-wide) work the same way.
  Keyset (cursor) lists use `CursorPaginationBar` and `useCursorNavigation`
  (`components/data-display/`), with a bounded `trail` in the URL for Previous. Both bars are MUI's
  `TablePagination` (`docs/ui-patterns.md`, Pagination).
- The app switcher (`components/shell/app-switcher.tsx`) moves a platform member between
  the Administration and Platform Administration workspaces. Multi-branch platform members land at
  All branches from the switcher; they pin a specific branch afterwards with the context button. A
  failed auto-pin (server error) also lands at All branches; one that fails because the context was
  rejected or already gone (403/409) instead sends the user to `/select-context` with no toast. A
  rejected organisation POST from the switcher opens the context dialog with no further explanation.
- Deep links into a protected route survive `/select-context` by path only: the redirect's `next`
  query param is validated against a prefix allow-list (`auth/context-destination.ts`) before the
  post-selection redirect uses it, so an unrecognized or external value falls back to `/profile`;
  `SAFE_PATH` rejects a `?`, so a deep link's own query string (e.g. tenant-directory paging) is
  dropped, not preserved.
- `app/error.tsx` is the root error boundary for anything thrown below the root layout, including a
  backend outage or a response that no longer matches the contract. It shows only Next's error
  digest as a support reference; server error messages are never rendered.
- The profile page renders the backend `/api/v1/auth/me` result for the selected context, including
  organisation, selected branch, assigned branches, roles, and permissions.
- Authorization/permission enforcement remains a backend concern; UI-displayed roles and
  permissions are informational and are not a trust boundary.
- The global shell (`components/shell/app-shell.tsx`) mirrors that same boundary: each module's
  rail navigation is filtered to the items the signed-in user's permissions satisfy
  (`workspace-navigation.tsx`'s `visibleNavigationItems`) — UI gating only, not authorization; the
  backend stays the authority. The rail's collapsed/expanded preference persists in a
  `finaxis_nav` cookie read server-side (`app/(authenticated)/layout.tsx`) so first paint already
  renders the right rail width.
- Administration ships the Overview, Approval queue, Users & access, Branches, Roles & permissions,
  Settings, Business date, and Audit trail pages.
- The Overview (`/admin`, `modules/administration/overview/`) shows four cards, each reading on its
  own behind its own Suspense boundary and each only to a holder who can read or decide it:
  Business date (the date and its status), Pending approvals (the queue's tab counts with a link to
  each tab, then up to five requests, users before branches, each newest first with Review), Operational
  readiness (five items, each Ready, Needs attention, Can't be checked or Couldn't be checked, each
  linking to the page where it is dealt with when the holder can open that page, under one teal
  bar for the share ready) and Recent activity (the latest audit events, up to five, each opening
  in the audit trail). A failed read shows in its own card, with its reference; when no card
  applies, one note under the heading says so. Known limits:
  - Readiness is five fixed rules over live reads (spec §10.8), not the platform's
    close-of-business readiness check, which the UI doesn't read yet (`docs/backend-gaps.md`
    BG-21); its counts are `size=1` reads (BG-15).
  - Institution profile is ready while the institution is active and its settings read: an unset
    `default_timezone` isn't missing (a new branch takes the institution's zone) and
    `base_currency` always reads the institution's currency (BG-04, BG-12).
  - People needs two active members, so someone other than the requester can approve. With fewer,
    it says a platform administrator can approve the first members (the platform checker); it
    doesn't count the institution's maker-checker switches (BG-02).
  - Identities still provisioning are noted apart and never listed as waiting (BG-11): the users
    preview reads past them (one read of at most 100), so it lists up to five requests waiting for
    a decision, and the queue holds the rest.
- The Approval queue (`/admin/approvals`, `modules/administration/approvals/`) lists memberships
  pending approval (User onboarding) and branches pending activation (Branch activation), each
  tab paged in the URL and counted in its label, and opens a page per request with who asked and
  when, the requested access (a user's) or the branch, control checks and a decision bar. The app
  bar's bell counts the approvals the caller could decide, from the platform's count route
  (`GET /tenant/approvals/pending-count`, BG-22): it leaves out the caller's own requests while
  maker-checker is on, and a kind they can't approve tenant-wide; its user count is capped by the
  User onboarding tab's, so it never counts an identity still provisioning unless the caller has a
  request of their own pending. Known limits:
  - A pending branch can be returned for changes (or withdrawn by its maker) beside Activate; a
    returned draft is resubmitted from its record. Approve takes an optional remark. There is no
    branch rejection, and still no approval-request model (`docs/backend-gaps.md` BG-01).
  - User onboarding's "Newest first" is the users endpoint's own order, by when each account was
    created (BG-09): an invitation that reused an existing account sorts by that account's age.
  - The maker comes from the record (`created_by`, `submitted_by`), so naming it needs no
    `audit.view` (BG-08). Approve or Activate is left out for its maker, with a note, only while the institution's
    maker-checker switch is known to be on: with it off they stay, under a note that the
    approval is recorded as a high-severity event, and without `settings.view` (or when the read
    fails) they stay and the platform's named refusal explains a refusal (`makerGate`,
    `readMakerCheckerSwitch`). Who edited a branch isn't exposed, so that refusal is explained only
    after it comes.
  - Each decision re-reads its subject and refuses before any write when it is no longer waiting
    (decided, or approved into identity provisioning), except that each lets its own end state
    through (an active or provisioning membership for Approve, an active branch for Activate, a
    revoked membership for Reject & revoke): the backend replays a same-key retry whose first
    response was lost, and refuses anyone else's, which reads as 'changed' for Approve and
    Activate and as Reject & revoke's own failure ('It may already be revoked') for Reject &
    revoke. Approve also refuses a
    blocked account (suspended, locked, deactivating, deactivated or archived). Neither refuses its
    maker before the write: the platform
    decides that. Reject & revoke has no maker check and doesn't refuse a blocked account, so a
    blocked account can still be rejected, and so can your own invitation.
  - An institution with a single administrator can't approve its own invitees or activate the
    branches it drafted while maker-checker is on: another administrator must, the institution
    switches maker-checker off in Settings, or a platform administrator acts as the platform
    checker from the institution record (BG-02).
  - A user whose identity is still provisioning was usually approved already: the queue marks
    them by their invitation (Identity in progress or failed; a re-invited member whose account
    was never provisioned reads Awaiting approval, BG-28) and the approval page offers no decision
    once approval ran, says when provisioning failed and links to the user record, which retries
    it (BG-11). Missing prerequisites (a role, a branch) are explained after the platform refuses
    (BG-07).
  - A tenant-wide `branch.approve` activates whichever branch is selected (BG-03). A pending
    branch grants no branch-scoped permission (platform #242), so the queue, the bell and the
    approval page are for tenant-wide holders only. The queue gates on `branch.approve`, which
    replaced the deprecated `branch.activate` (V21).
  - The requested roles and branch assignments show one page of 100 each and say so when there
    are more; the membership is read by the id the user read carries (BG-09). The bell has no push
    updates (BG-22).
- Business date (`/admin/business-date`, `modules/administration/business-date/`) reads
  `GET /tenant/business-date` and `GET /tenant/business-date/history` and renders the current date,
  status, and a paginated history table, plus an app-bar chip (spec §8) linking back to the page.
  Every mutation (start/complete close of business, reopen, advance) is a Server Action behind a
  shared `ReasonDialog`, gated on its own permission code and `business_date.view`
  (`docs/backend-gaps.md` BG-31), and a 409 lock-timeout response surfaces as a retryable "another
  change is in progress" error without losing the request's idempotency key. Known limits:
  - No close-of-business readiness checks (the prototype's checklist) — the platform exposes them
    now, but the page doesn't read them yet (`docs/backend-gaps.md` BG-21).
  - Advancing the date has no upper bound beyond the new date being later than the current
    business date (days can be skipped); the prototype's calendar picker and reason-length
    affordances are a later visual pass.
- The Audit trail (`/admin/audit`, `modules/administration/audit/`) reads
  `GET /tenant/audit-events` and `GET /tenant/audit-events/{id}` and renders them with pagination,
  a detail drawer (before/after JSON, actor/entity/branch facts), and removable actor/entity chips
  (`?actorId=`/`?entityId=`, the latter reachable only via a hand-edited or shared link today).
  Known limits:
  - Only structured filters exist (entity type, entity, action, actor, date range) — no
    free-text, outcome, severity, branch, or subject filter yet, although the platform now has
    them (`docs/backend-gaps.md` BG-16).
  - An actor is filtered by picking a user in the Actor search (the first 10 matches; it needs
    `user.view`) or by clicking their name on a visible row. The picker (`AuditActorPicker`) takes
    the applied `actorId`, so its search starts over, empty, when the filter changes, and it
    refocuses its input after its own pick lands (never for a filter change it did not make).
  - Actor and entity names are resolved only for the IDs on the current page (deduplicated,
    bounded lookups); an actor or entity not resolvable falls back to their id.
  - The branch lookup used to label rows is bounded to the first 500 branches in the tenant.
  - The Branch column shows each row's branch: on rows recorded before the platform's fix, the
    _request's_ selected context, not necessarily the branch the action was performed on; newer
    rows carry the branch acted on (wire contract §E.4, `docs/backend-gaps.md` BG-16).
    Relabelling this in the UI is left to a later visual pass.
  - The table shows short IDs. The drawer's Actor fact shows the resolved name when one is
    available, else the full actor user ID (with the actor's external subject in parentheses when
    it has one); the drawer's entity, request, and correlation IDs always render as full IDs — all
    selectable text (no copy affordance yet).
  - Times render in the organisation's timezone (labelled, e.g. `Africa/Nairobi`), falling back to
    UTC — and branches to short IDs — whenever `/tenant` or `/branches` isn't readable in the
    current context, which is the more common fallback case (e.g. the backend seed's IAM_ADMIN
    role, which holds `audit.view` without `tenant.view` or `branch.view`); a timezone value
    `Intl` itself rejects falls back the same way, but that is rarer.
- Branches (`/admin/branches`, `modules/administration/branches/`) lists and searches branches
  (code/name search, status and type filters, five sortable columns) from `GET /branches`,
  creates a draft, and drives the lifecycle (submit, discard, activate, withdraw or return,
  suspend, reactivate, close) and user assignments (assign/revoke) as Server Actions behind
  `ReasonDialog`/`ConfirmDialog`/`AssignmentDrawer`. The record page (`RecordHero` + `RecordTabs`) renders Overview, Users, and
  Audit tabs. A draft or active branch is edited on `/admin/branches/{id}/edit` (the create form's
  fields with the code and type fixed; only changed fields are sent), and both create forms take
  an optional address (`docs/backend-gaps.md` BG-13). Known limits:
  - The directory's People column counts distinct active assignees (BG-15) and reads "—" with its
    reason where `branch_assignment.view` doesn't cover the branch. The approval queue's Branch
    tab leaves it out.
  - The platform has no branch edit route, so the platform workspace shows the address read-only,
    and list items carry no address (BG-13).
  - Activate is left out for the branch's creator (`created_by`) only while maker-checker for
    branch creation is known to be on (`docs/backend-gaps.md` BG-08); the tenant route doesn't
    refuse its submitter, and an editor's refusal is explained after it comes.
  - A selected branch pins nothing (`docs/backend-gaps.md` BG-03): a tenant-wide holder reads and
    acts on any branch, and a branch-scoped one gets the Forbidden state for a branch its grant
    doesn't cover. An action passes the route's own gate in the selected context and the target
    check at the branch: a role held at two ACTIVE branches acts on either while one of them is
    selected, and on neither at All branches. The directory lists only the branches a
    branch-scoped `branch.view` covers, and says so.
  - Withdraw (the branch's creator or latest submitter) and Return for changes (anyone else) are
    one platform route, told apart by the caller; a draft with a reason shows "Sent back:
    <reason>", since the record can't tell a withdrawal from a return. Like Submit and Activate,
    they and Discard act on a pending or draft branch only through a tenant-wide grant; Discard is
    never offered for the head office, and a discarded draft's code stays taken
    (`docs/backend-gaps.md` BG-01).
  - The directory's Type filter offers only the two platform types (`HEAD_OFFICE`, `OPERATIONS`);
    a tenant-defined type filters only through a hand-edited `?type=` URL.
  - The toolbar search commits on Enter or blur, not as you type.
  - The Users tab reads each visible assignment's user for the name and email: the platform's
    assignment rows now embed the name, but not the email (`docs/backend-gaps.md` BG-09).
- Roles & permissions (`/admin/roles`, `modules/administration/roles/`) lists roles from
  `GET /tenant/roles`: code/name search, status and system/custom filters, and sortable
  Role/Code/Status headers. It creates and edits custom roles and activates or deactivates them.
  It grants permissions from the catalogue (search, risk filter, grouped by module, several per
  submit) and removes them after a confirmation. It also assigns or revokes the role
  institution-wide or at one branch. The record page renders Overview, Permissions, Assignments,
  and Audit tabs. Known limits:
  - The directory shows no description or created date, which role summaries don't carry
    (`docs/backend-gaps.md` BG-09). It shows Permissions and People counts (BG-15); People is "—"
    without a tenant-wide `role_assignment.view`. Record pages still count with a `size=1` read.
    Its default order is newest first.
  - The toolbar search commits on Enter or blur, not as you type.
  - Backend `validation_failed` violations aren't mapped onto form fields; the forms apply the same
    rules client-side (`docs/backend-gaps.md` BG-09).
  - System roles are immutable (the backend answers 409), so their edit, status, and permission
    controls are hidden. They can still be assigned.
  - A grant submit carries up to 25 permissions. Each is its own write, with an idempotency key
    derived from the drawer's key, so a partial failure shows what landed and a retry replays
    it.
  - The catalogue (88 codes, 87 ACTIVE) and a role's granted set are each one bounded read of 100.
  - A mutation needs the views the platform pairs with it (`auth/permission-views.ts`, BG-31). The
    grant drawer adds them ("Also grants …") and posts them first, a view a granted
    mutation needs has no Remove ("Needed by …"), and platform-scope codes aren't offered.
  - Below the tenant administrator, nobody adds to their own access (platform #342): on a role you
    hold, Grant permissions and Activate are left out with a note, the Assign role search and
    a branch's Assign user search leave you out, and the grant drawer never offers
    `user.assign_self`. The user record does the
    same for Assign role and Assign branch on your own record.
  - "Active assignments" counts assignments, not distinct users (BG-15).
  - A branch-scoped assignment needs the user's existing assignment at that branch, and a branch
    context offers only its own branch.
  - Assigning is offered only for ACTIVE roles. Administrators can archive a custom role once it
    has no active assignments; archiving is final, keeps the code, and leaves the role out of the
    directory unless Status is Archived. An archived role offers no Edit, status or permission
    changes. There is no delete (BG-27).
  - Clearing the description removes it (BG-34).
  - The Audit tab shows the role's own changes. Assignment changes are audited per assignment
    (BG-16).
- Settings (`/admin/settings`, `modules/administration/settings/`) reads the catalogue and the
  tenant's stored keys in one bounded read, and files them under the platform's own groups with its
  labels and descriptions, on a tab for each subject (`SETTINGS_TABS`, `settingsOf`): General
  (General, Business date, Audit, a group no tab names, and the keys outside the catalogue in a
  collapsed "Other stored settings"), Approvals (`/admin/settings/approvals`) and Members
  (`/admin/settings/members`). A holder of `settings.update` (and its
  view) tenant-wide edits the default time zone (an IANA zone) and flips the ordinary switches, each
  after a confirmation; turning automatic advance on also needs `business_date.advance`, so the
  switch says so instead. Reset to default is offered once a value is stored (`is_default`).
  Every second-person check (`isGuardedSwitch`, platform ADR 0066) is turned on at once and off
  only by a request that somebody else approves: a holder of `maker_checker_switch.disable` asks from the
  switch, and the Requests tab (`/admin/settings/requests`) lists the requests and opens each for its decision.
  The Members group sets how a new member number is written (platform #532): a prefix of up to six
  capital letters, digits, `/` or `-`, the number of digits (1 to 12), and whether the home branch's
  code is in it. It also sets how many years (7 to 100) a former member's personal data is kept before an
  approved erasure may remove it (platform #781). The typed values are checked on their field before they are sent.
  Base currency (the institution's own currency) is read-only, and audit retention (the
  platform's) is edited on the institution record's Settings tab in the platform workspace
  (`docs/backend-gaps.md` BG-04, BG-12).
- Regulatory profile (`/admin/regulatory-profile`, `modules/administration/regulatory-profile/`)
  reads `GET /api/v1/tenant/regulatory-profile` (ADR 0060 W2, W3, W7), which names no tenant and
  needs `regulatory_policy.view` tenant-wide, and renders the pack in force on the business date
  (name, code, regulator, licence class, market, version and its window), the supported languages
  with the default marked, and the version's stored parameters with their citations. It is
  read only: a platform administrator sets the pack. A tenant with no binding in force, or a pack
  with no version in force on the date, gets an empty state; a refused read gets the forbidden
  state; any other failure the usual error state. The parameter table is one version's bounded key
  set, a named exception to the paging rule (`AGENTS.md`). Known limits:
  - Only the English interface exists, so the languages card says so and there is no switcher.
  - Values are formatted by type (Yes or No, a percentage, a MONEY amount with its currency's minor
    units); a value of a type the page does not know shows as its stored JSON or text.
- Business calendar (`/admin/business-calendar`, `modules/administration/business-calendar/`)
  lists the market's public holidays and the closures of the institution and its branches
  (`GET /api/v1/tenant/business-calendar/holidays` and `.../closures`, platform #507). A holder of
  `business_calendar.propose` proposes a closure (whole institution only tenant-wide; a branch only
  at its ACTIVE branches); a holder of `business_calendar.approve` approves, rejects or cancels one,
  and the proposer withdraws its own. Branch decisions go through the branch grant, so a branch
  whose status the index does not give is judged by that grant and the platform answers the rest.
  Known limits: the branch index is read to 500 branches, and the page says when it is capped.
- Authority limits (`/admin/authority-limits`, `modules/administration/authority-limits/`) lists the
  limits on approving and reversing journals. A limit is proposed by one person and decided by
  another; the platform keeps one approved window per subject, class and currency (V63). A subject
  is a role or a person; a person's limit replaces its roles' limits, and no limit in force means
  the act proceeds. The proposer never decides its own limit, and the record says why a decision is
  blocked.
- By-laws (`/admin/bylaws`, `modules/administration/bylaws/`) lists the versions of the institution's
  by-laws (`GET /api/v1/tenant/bylaws`, platform #534, ADR 0062 D6): the entrance fee, the exit
  notice, the dormancy period, who may join, and what applies to shares, payments, deposits,
  savings and loans. A holder of `bylaw.propose` proposes a whole version,
  starting from the approved one's values; a second person with `bylaw.approve` approves or rejects
  it, and only the proposer withdraws it. The platform keeps one pending version, so the form gives
  way to a link to it. An approval ends the version before it the day before the new one starts.
  By-laws may be stricter than the law, never looser (platform pull request 814): the list, the
  record and the form say which values go beyond it and the limit that applies instead
  (`legal_limit_breaches`), and a pending version that does can only be rejected or withdrawn.
- Message templates (`/admin/message-templates`, `modules/administration/message-templates/`) lists the
  texts of the messages to applicants and members (`GET /api/v1/tenant/notification-templates`,
  platform #536): the institution's own wording, then the platform's. A message's page shows both and
  says which is sent; a holder of `notification_template.manage` writes, changes or switches off the
  institution's. The form lists the placeholders the platform names, and a save sends the version it
  replaces. A first wording has none to send, so the text is read again before that save.
  `message-catalogue.ts` holds the messages' names and what each placeholder means.
- Regulatory pack bindings (the institution record's Regulatory pack tab,
  `app/(authenticated)/platform-admin/tenants/[tenantId]/(record)/regulatory-pack`, and
  `modules/platform-administration/regulatory/`) list an institution's pack history, newest request
  first (`GET /api/v1/platform/tenants/{tenant_id}/regulatory-bindings`, platform #513, ADR 0060 W3).
  A holder of `regulatory_binding.request` requests a pack for an ACTIVE or SUSPENDED institution (a
  change takes a start date; an initial pack takes none); a holder of `regulatory_binding.approve`
  approves or rejects a pending request, and the requester never decides its own. Both need
  `regulatory_pack.view`. The platform has no withdraw: a mistaken request is rejected. A pending
  request blocks another (a note says so), and an institution that is not operating shows its
  pending request with a note in place of both decisions, since its own approval decides it. Statuses read
  "Approved" and "Replaced", with the period, as a change may be future-dated.
- Institution data keys (the institution record's Data keys tab,
  `app/(authenticated)/platform-admin/tenants/[tenantId]/(record)/data-keys`, and
  `modules/platform-administration/data-keys/`) list an institution's data-key versions, newest first,
  in UTC, with the key-encryption key reference and the items still encrypted under each
  (`GET /api/v1/platform/tenants/{tenant_id}/data-keys`, platform #505, ADR 0060 W6). The tab needs
  `tenant_data_key.view`. A holder of `tenant_data_key.rotate` (with its view, tenant-wide) rotates the
  key: the dialog names the institution and both versions, and a reason is required. Rotation is
  offered only for an institution whose status holds data and that has an active version. The same
  holder destroys a retired version once nothing is encrypted under it: the version number is typed
  again, since it can't be undone, and the version stays listed as Destroyed. No key material is ever shown.
- Encryption keys (`/platform-admin/encryption-keys`, same module) re-wraps every institution's data keys
  under the current key-encryption key (`POST /api/v1/platform/data-keys/kek-rewrap`), with
  `tenant_data_key.rotate` and its view. Each press is one batch (500 by default) with a reason of its
  own, and the page says how many keys are left. The platform has no read of that number, so nothing is
  claimed before the first batch.
- Market holidays (`/platform-admin/market-holidays`, `modules/platform-administration/market-holidays/`)
  lists the platform's public holidays of every market, filtered by market, status and a window of
  dates, and adds, renames and cancels them (`/api/v1/platform/market-holidays`, platform #507,
  ADR 0060 Q7). `business_calendar.view` reads; `market_holiday.manage` (with its view) writes, with no
  second person. A holiday applies at once, and must fall at least two days ahead (UTC) and after every
  institution's business date in its market; a cancelled holiday is kept and cannot change. The add
  lands on the list filtered to the new holiday. Known limit: the end-to-end fake pins its "today" to a
  fixed day (`e2e/fake-api/routes/market-holidays.mts`), so its refusals agree with the platform only for
  the dates its fixtures use.
- Message templates (`/platform-admin/message-templates`) are the platform's own wording of the messages to
  applicants and members, which every institution without its own sends
  (`/api/v1/platform/notification-templates`, platform #808). They share
  `modules/administration/message-templates/` with the institution's screens, told apart by its
  `MessageSet`. `notification_template.view` reads, `notification_default_template.manage` rewrites one at
  the version it was read, and none can be added or switched off.
- Failed jobs (`/platform-admin/failed-jobs`, `modules/platform-administration/failed-jobs/`) lists the
  background jobs whose retries have ended, across all institutions, the latest failure first, in UTC
  (`GET /api/v1/platform/failed-jobs`, platform ADR 0063 decision 13). `background_job.view` reads;
  `background_job.rerun` (with its view) runs one job again, or up to 1,000 of its kind, each with a
  reason. A job is safe to run again: it first checks what is already done. The platform has no filter
  and shows none of a job's data, only its kind and a failure code. A kind the page doesn't know is
  spelled out from its name.
- Regulatory packs (`/platform-admin/regulatory-packs`, `modules/platform-administration/regulatory/`)
  lists the platform's packs by code, filtered by market and status; a pack's record lists its
  versions, newest first, filtered by status; a version's record shows its facts and who proposed,
  submitted and approved it, the changes from the version before it (the platform's diff, or every
  parameter as new for a first version) and its parameters by key (`/api/v1/platform/regulatory-packs`,
  platform #513, ADR 0060 W1, W2). `regulatory_pack.view`, platform organisation only, reads everything.
  A pack with no version in preparation offers "Propose a version" (`regulatory_pack.propose`, with
  `regulatory_pack.view`), which opens `.../versions/new`, prefilled from the latest APPROVED version's
  parameters. A version in preparation is amended on `.../versions/{id}/edit` (a draft, by its author,
  parameters only). A draft's author submits, withdraws or edits it; a pending version's checker
  (`regulatory_pack.approve`, with the view) approves it (which replaces the open approved version),
  returns it to its author or rejects it, each with a reason of up to 500 characters. The author and
  the submitter of a pending version see why they cannot decide it. The form sends an untouched row
  exactly as it was read (its value and its citation, untrimmed), and values are encoded per type (an
  INTEGER is the only JSON number; money, decimals and percentages are strings; a yes-or-no is a JSON
  boolean). An ENUM is either "One of a set" (a string) or "Several of a set" (an array, even with one
  member or none); a stored type this form does not know is kept as stored and shown read-only. Keys
  and citations are counted in UTF-16 units (the request DTO's length), a summary and a reason in code
  points (the service's), so no value passes through `Number`. The platform's refusals
  are named on the field they concern (the start date, the summary) or in the form alert with their
  request reference, with one alert each. The fake serves the seven writes against each run's own versions
  (`e2e/fake-api/routes/regulatory-packs.mts`), in the platform's check order. Known limit: the fake's
  version fixtures are fixed, so the diffs and the withdrawn versions here are the fake's, not the
  platform's, and its parameter checks are an approximation of the catalogue (the platform's catalogue
  holds the key and value rules); it requires the four keys every licence class carries in a set, and
  it stamps every write with one fixed instant rather than the wall clock.
  A pack's record also has a tab for its chart templates (`.../templates`, filtered by status, each
  with a page of its accounts in every language) and one for its reporting lines
  (`.../statement-lines`, by statement and by the date they are in force; today when none is given).
  Both are read only: the platform's migrations write them (`/api/v1/platform/chart-templates` and
  `/reporting-lines`, platform #523).
- Configuration changes (`/admin/configuration-changes`, `modules/administration/configuration-changes/`)
  lists who changed which configuration value, when, and from what to what, newest first
  (`GET /api/v1/tenant/configuration-changes`, platform #504, `config_change.view`, tenant-wide).
  Dates are days in the institution's zone, sent as instants with the To day exclusive. A
  sensitive value reads "Hidden", a JSON null reads "Empty" and an empty string "Empty text". The
  drawer shows the change from this page's rows, since the platform has no detail route for it; an
  `event` that is not on the page gets a note instead.
- Users & access (`/admin/users`, `modules/administration/users/`) lists the tenant's users
  from `GET /tenant/users` (search, user status and membership status filters; newest first,
  no sort) and opens a record with the membership lifecycle (approve, reject and revoke,
  suspend, reactivate, revoke) and Overview, Roles & access, Branch assignments and Audit tabs.
  The Audit tab offers four views: User record, Account, Membership (by the id the user read
  carries) and Performed by. "Invite user" (`/admin/users/new`) is a four-step wizard
  (Identity, Access, Invitation, Review), open to a holder of `user.invite`, `membership.view` and
  `user.view` institution-wide, and of `user.assign_branch`, `branch_assignment.view`, `role.view`
  and `branch.view`; it posts one invitation, which a different
  administrator must approve, and opens the new user's record (or the directory when the reply has
  no readable id). Known limits:
  - The directory shows only what user summaries carry, and the onboarding state is derived
    from the membership and user statuses (`docs/backend-gaps.md` BG-09). On the record, the
    membership's `invitation` splits a provisioning identity into in progress and failed, and the
    Overview's Onboarding card gives its status (with the attempts while it failed or is in
    progress), the failure's reason by its code and its last update (BG-11); a list row carries
    none, so it reads "Provisioning identity".
  - A user's membership is read by the id the user read carries, with `membership.view` held
    institution-wide, as the platform checks it (BG-33), and the Branch assignments tab pages
    their active assignments on the platform, newest assigned first, each naming its branch
    (BG-09); a branch-scoped `branch_assignment.view` sees only its branches, whichever branch is
    selected (All branches too), and says so (BG-03). Assign branch offers the first 100 active
    branches to a tenant-wide grant, and the branches a branch-scoped grant is held at otherwise.
    Assign role offers the active roles among the first 500 by name (the role index's ceiling)
    and says so under the Role field when there are more (BG-09).
  - Approve is left out, with a note, for the user's inviter (the record's `created_by`)
    while maker-checker for user invitations is known to be on, and for a blocked account, and
    withheld once approval ran; with the switch off it stays, under a note (BG-08).
    Other refusals are explained by their codes (BG-07, BG-08).
    Once provisioning failed, Retry provisioning (`user.approve`) stands in for Approve, and an
    invited member awaiting their first sign-in can be sent their invitation again
    (`user.invite`), once a few minutes (five by default, configurable on the platform) have
    passed since their account was set up or an invitation was last sent, in any institution
    (BG-11).
  - Reject & revoke and Revoke say the person can be invited again: the invite wizard re-invites a
    revoked member on the same membership (BG-28). A pending row whose account is still
    provisioning reads its membership's invitation (one read per such row, with `membership.view`
    tenant-wide), so a re-invited member whose account was never provisioned reads Awaiting
    approval in the directory, the queue and the overview's preview. At most 10 rows a page are
    read (`ROW_INVITATION_LOOKUPS`); the rest, and any whose read fails (logged as one line per
    page, by count and status), keep the status-only label. The counts (the bell, the
    queue tab, the overview) still leave such a member out: only the membership detail carries
    the invitation (BG-28).
    Suspend and Revoke are left out, with a note, on your own record (BG-35). Revoking your own branch
    assignment from the Branch assignments tab shows no self warning (layer 08's
    `RevokeAssignmentButton` has no `self` prop, unlike the Roles & access revoke); at the
    selected branch it invalidates your context, and the next request goes to context selection.
  - A branch-scoped role offers only branches the user is assigned to, from one page of 100 of
    their assignments, and says so when there are more: a page that held none of their branches
    says so under the Scope field instead of claiming none, and one that held some offers those
    and says "Only the first 100 of their branch assignments are offered." under the Branch
    field. Role assignment changes are audited per assignment and branch assignment changes on
    the branch, so the Audit tab, which doesn't use the platform's `subject_user_id` filter yet,
    can't show them (BG-16).
  - A count or list that couldn't be read says so rather than vanishing or reading as none: the
    Overview's role and branch counts show `Couldn't be loaded` (with the request reference) and
    leave a row out only when you may not read it; the Branch assignments empty state names what
    could not be seen (the branches a branch-scoped view can't see); and an empty role index (a
    failed read) reads "Roles couldn't be loaded", not "no active roles".
  - The Membership card shows the staff number ("—" until the first activation), who last
    invited them (the re-inviter after a re-invite) and when they were first invited, and Edit
    membership changes the type and the primary branch, sending only what changed. Its branch
    options are one page of 100 active branches by name, with the current one always offered, and
    it says when there are more, or that the branches couldn't be loaded (BG-17). There is still no
    phone, last activity, MFA or profile edit: the platform has the phone and last sign-in in the
    platform context only (BG-17).
  - The toolbar search commits on Enter or blur, and backend `validation_failed` violations
    aren't mapped onto form fields (BG-09).
  - The invite wizard offers the first 100 active roles and the first 100 active branches by
    name, and says so when there are more. Its Identity step checks the email against this
    institution's users (at most 500 search matches are read; past the ceiling the platform's own
    refusal is the backstop); a 403 from that check asks for a reload (a stale context, or a
    branch-scoped `user.view`, BG-33). A revoked member's email isn't refused: the first Continue
    says by name that the invitation re-invites them, on the same membership, keeping their account
    as it is, and the next one goes on; the Review step says so too (BG-28). The invitation itself
    is posted first, and a taken email, or a username a member here holds, is named only after
    that fails, so a retry with the same idempotency key replays; the naming keys on a 500, and
    the platform now answers 409 `conflict`, so a generic error shows instead (BG-07). A revoked
    member's email is never named after a 409: the platform re-invites it, so the 409 names an
    inactive institution or a change since the check, never the username, which a re-invite never
    checks; a 409 also drops the re-invite note, so the next Continue checks again. An account in
    another institution can't be seen: its email is reused with its own name, username and phone,
    which the Review step says, and a username it holds is refused (a 409 since the platform's
    fix).
  - The Invitation step starts from the contract's flag defaults (identity-provider invitation on,
    application invitation off), and either can be changed. The identity provider's email asks
    them to verify their address and set a password, with a 72-hour link; whether the emails go
    out depends on the platform, and an undelivered one isn't shown (BG-25). The phone can't be
    viewed afterwards in this workspace (BG-17).
    Nothing is kept across a reload.
- The Platform Administration workspace (`/platform-admin`, reachable only when the selected
  context's organisation is the platform organisation) manages SACCO institutions through
  `modules/platform-administration/tenants/`: the directory, the create-draft wizard, amend, the
  record's lifecycle (submit, approve, return for changes, reject, suspend, reactivate,
  deprovision) and bootstrap retry. Times show in UTC. The directory's Active branches and Active
  members columns (BG-15) read "—" with their reason without tenant-wide `branch.view` /
  `user.view`.
  - The reserved platform organisation is hidden from the directory and its record URL shows the
    not-found page (the layout's `notFound()` answers HTTP 200). The platform now leaves it out of
    the list itself, but the count still subtracts it, so an unfiltered count reads one low
    (`docs/backend-gaps.md` BG-29). One check, `isInstitutionId` (a UUID that is not the
    platform organisation, in any letter case), guards the record and every route under it (its
    five tabs, amend, and the branch and user records and the branch draft), and every Server
    Action that takes an institution id.
  - The create is posted first, and only after a 500 does one lookup (one page of 100 matches)
    name a duplicate tenant code; the platform now answers a duplicate with 409 `conflict`, so the
    code isn't named (BG-07). A retry with the same idempotency key replays.
  - Approve, Return for changes and Reject are left out, with a note, for the request's
    `requested_by` and `submitted_by`, which the Overview names; no institution switch relaxes the
    platform's own checker. Someone who amended the draft is refused an approval or a rejection by
    the platform, by name, but may return it (BG-08).
  - Return for changes sends a pending request back to draft with a required reason, which its
    Overview shows until it is submitted again (BG-01). Amend opens pre-filled from the draft (the
    legal name, registration number and first administrator, which the Overview also shows) and
    sends only what changed, plus an optional business date (BG-14). The record's Settings tab
    (shown with `tenant_setting.manage_platform`) edits the institution's audit retention
    (2555 to 36500 days, an optional reason; Reset to default while a value is stored), for an
    ACTIVE institution only (BG-12). There is still no Audit tab, though the platform has the route
    (BG-06; entry 25).
  - The toolbar search commits on Enter or blur, not as you type.
  - The record's Branches and Users tabs list an institution's branches and users; a branch record
    is read-only (its address shown, no edit, BG-13), and "Create branch draft" is offered for an
    active or provisioning institution, with no membership inside it needed (BG-18).
  - The platform checker (`modules/platform-administration/checker/`, ADR 0028, BG-02): while an
    institution has no active member besides its first administrator, its Users tab says so and
    offers Approve on each pending member; while it has no active branch besides its head office,
    its Branches tab offers Submit on a draft and Return and Activate on a pending branch. Each
    window is one bounded read of the institution's ACTIVE rows (`size=1`): open while there are
    none, or one the system made (`created_by` null). Approve is left out for the member's inviter
    and the member themself, and Activate for the branch's creator or latest submitter, who may
    withdraw it instead, even once the window has closed; a closed window's tab says the
    institution approves its own. A failed window read is shown above the list (a warning note,
    with its reference; a refused read says it's a permission) and leaves the actions offered, which
    the platform's named 409 refuses in a closed window.
  - A user's record (an institution's user, or an account under Users) suspends, reactivates or
    deactivates their sign-in account on the whole platform. Deactivate asks for the username typed
    back and can't be undone; your own account can't be suspended or deactivated (BG-35).
  - Users (`/platform-admin/users`, BG-10) is everyone with an account, across all institutions:
    search by name, username or email, filter by account status or by an institution, sort by
    user, email, account status or creation. An account's record shows its phone ("—" when none) and
    last sign-in ("Never"), and the institutions it belongs to (each row opens the user's record
    there). Edit profile changes the display name and the phone (a phone can be replaced, not
    removed), with `user.update` and `user.view`, never for a deactivated or archived account
    (BG-17). The overview's Platform operators tile counts the directory's own filter for the
    platform organisation (active accounts with a platform membership) and, with `tenant.view`,
    links to it. The record's Institutions rows are links only with `tenant.view` too; an
    institution's user record links back to the account (View account).
  - The overview counts institutions by lifecycle (subtracting the platform organisation, which
    the platform already leaves out, so the active count reads one low, BG-29)
    and platform operators, one read each (`size=1`, or the total of a five-row preview, BG-15),
    and lists up to five institutions pending approval and five drafts. The bell counts the
    institutions pending approval that the operator could approve, never one they requested or
    submitted (`GET /platform/approvals/pending-count`, BG-22).
- Legal/support links (`/legal/terms`, `/legal/privacy`, `mailto:support@finaxis.io`) and
  `/forgot-password` are placeholders; the first three routes resolve to the app's `not-found`
  page until real content exists.
- The Finaxis mark (`FinaxisLogo`, `app/icon.tsx`) is a temporary geometric placeholder pending
  the official logo asset.

## Next recommended implementation steps

1. Add Keycloak claim mappers and enforce authorization/permissions server-side, instead of
   treating UI-shown roles as informational only.
2. Replace the temporary `FinaxisLogo` mark with the official brand asset.
3. Expand the theme's component defaults only as real screens demand them.
