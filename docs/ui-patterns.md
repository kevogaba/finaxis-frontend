# UI patterns

The rules every page follows, and the shared part that carries each one. They were agreed with the
owner on 2026-12-23 ([design](superpowers/specs/2026-12-23-ui-consistency-design.md)). Change a rule
here and in the shared part together, never in one page.

## Header actions

A record's or a list's header shows **at most one filled button, one outlined button and a "More
actions" menu**. `HeaderActions` (`components/data-display/header-actions.tsx`) is the only way to
put actions in a `RecordHero` or a `PageHeader`.

- **`primary`** (filled): the next step in the record's life, such as Submit, Approve or Activate.
  Leave it out when there is none: an active record has no next step.
- **`secondary`** (outlined): the counterpart of the primary (Reject beside Approve), or Edit.
- **`more`**: everything else. An action that ends or undoes something takes `danger`: it is red
  and sorted last, after a divider.
- One action on its own is a button, not a menu of one. `HeaderActions` does this.
- Approve and Reject are always in the header. There is no "Decide" card.
- An action's confirmation is a `ConfirmDialog` or a `ReasonDialog`.
- In a tabbed section the header is in the layout: `SectionHeaderActions` picks the tab's actions.

## No disabled actions

An action the person cannot take now is **not shown**.

| Why it can't be taken                                | What to show                                                            |
| ---------------------------------------------------- | ----------------------------------------------------------------------- |
| The record's status rules it out                     | Nothing                                                                 |
| They lack the permission                             | Nothing, and no note                                                    |
| They are the blocker, or someone else must act first | `RecordHero`'s `note`, one sentence that says who can act or what to do |

A note reads like "You proposed this rate, so someone else must approve or reject it." Rules files
return the list of actions that are open (`availablePeriodActions` in
`modules/accounting/fiscal/fiscal-rules.ts`), not an allowed flag with a reason.

This covers actions only. These may still be disabled: pagination at either end, a button while its
own request runs, a wizard's Back on the first step, a form field, an option in a picker, and an
editor's add-row or remove-row button at its limit.

## Spacing and cards

- The gap between a page's blocks is `PAGE_GAP` (20 px). `RecordHero`, `PageHeader` and `RecordTabs`
  bring it below themselves; everything under them goes in one `PageStack`.
- A page or a layout sets no vertical margin (`mb`, `mt`, `my`).
- Every card is a `SectionCard` with a title: a record's facts are "Details", and a record's table is
  named after its rows. A list page's one table needs no title, since the page's title names it.
- Home's module cards (`modules/home/components`) are the exception: each is a link to its module, so
  they are not `SectionCard`s. Copy them nowhere else.
- A `DescriptionList` goes straight into its `SectionCard`, with no padding around it.

## Tabs

- The header and the tabs live in a `layout.tsx`; each tab is a page beneath it. Switching tabs
  leaves them in place and replaces only the content.
- The layout renders its pages in `<TabContent>` (`components/data-display/tab-content.tsx`), which
  shows the `section` skeleton below the tabs while the next tab loads.
- A record with more tabs than fit in one row puts them in groups (owner decision, 2026-12-26): give
  `RecordTabs` a tab with `sections` and it shows them as a second, lighter row of link tabs, and as
  a "Section" list on a phone. Each section keeps an address of its own, the tab opens on its first,
  and a tab with one section has no second row. `waiting` counts what in it needs a decision. The
  member record is the example: Overview, Profile, KYC, Changes and History. In e2e, use
  `openSection` (`e2e/support/admin.ts`).
- **Never put a `loading.tsx` beside such a layout.** Next would then prefetch the layout as a
  finished piece and keep it after `refresh()`, so the header would show the old status and actions.
- Tabs that must stay on one URL (a search parameter) keep the header outside a `<Suspense>` whose
  `key` is the tab and whose fallback is the same skeleton.

## Edit pages

An edit form with a page of its own has its own `PageHeader` ("Edit role", with the record's name in
the eyebrow), and no record tabs or actions: any of them could leave a half-typed form. Put the
record's header, tabs and tab pages in a `(record)` route group, and `edit/` beside it.

## Forms

A form reads like the user, branch, role and by-law forms (owner decision, 2026-12-24):

- One left-aligned column, 640 px wide (`maxWidth: 640`), in a `Paper`: one field to a row, on every
  screen size. Don't put fields side by side to save height.
- The label is above the field and its help below. A required field has the asterisk; an optional one
  says "Optional." in its help.
- One choice out of several is a select. Sections sit under a heading in the same column.
- A phone number is entered through `PhoneField` (`components/data-display/phone-field.tsx`), never a plain
  text field: a country code found by name or number, starting on the institution's country, and the number
  as it is dialled. It holds E.164; check it with `isPhoneNumber` (`lib/phone.ts`). A free-text contact that
  may be a phone number goes through `contactProblem` and `withPhoneAsE164`.
- Cancel (outlined), then the one filled button, end the form at the column's right edge.
- At most 8 fields in a form, or in one step of it. More are organised in steps with `WizardForm`,
  whose steps keep the same 640 px column, and each step is then edited on a small form of its own (a
  member's addresses: both in two steps the first time, then one at a time).
- Different things get different forms, each on its own page, never one form of repeated blocks: next of
  kin, nominees and beneficiaries are added and edited one person at a time, from their own card.

A table-like editor, whose rows pair an account with an amount (journal lines, exchange rates, mapping
sets), is the exception.

## Unsaved changes

Leaving a page with unsaved changes asks "Leave without saving?" first
(`components/navigation/unsaved-changes.tsx`).

- A React Hook Form calls `useUnsavedForm(control)`; an editor with its own state calls
  `useUnsavedChanges(unsaved)`. A test fails on a form without it. Pass `{ shouldDirty: true }` to a
  `setValue` that is the person's own edit, or the form won't notice it.
- Every link asks, because every link is `components/navigation/next-link.tsx`: don't import
  `next/link`. A control that navigates without a link wraps it: `guard(() => router.push(...))`.
- A link whose words, or the error it sits in, already say it ("Leave without saving", "Reload the
  lines") takes `dropsChanges` and doesn't ask.
- Back and Forward ask where the browser has the Navigation API. Closing or reloading the tab brings
  up the browser's own question. A save never asks: its redirect is not a link.
- Dialogs, drawers and forms that keep nothing (a dry run) don't ask.

## Loading

- Every section has a `loading.tsx` that renders `RouteSkeleton` with its own address. It shows the
  shape of the page that is coming: `list`, `record`, `form` or `overview`.
- Next uses a section's loading file for every page beneath it, so `RouteSkeleton` reads the shape
  from the address. A new form route adds its last path segment to `FORM_SEGMENTS`.
- A filter or a page change inside a list keeps the rows and shows `ListNavigationProgress`.

## Pagination

- Every list uses MUI's `TablePagination`, whose arrows are labelled "Go to next page" and so on:
  `TablePaginationBar` for numbered pages, `CursorPaginationBar` for keyset ones. Don't build a pager
  from text buttons: they overflow on a phone.
- A keyset list has no total, so it reads "21–40 of more than 40", and only its last page names the
  total. When the position can't be known it says how many rows are shown.
- The controls wrap on a narrow screen. While a page loads a second press is ignored rather than the
  arrow disabled, so keyboard focus stays on it.

## Words and dates

- A status that waits on a second person reads "Pending approval" everywhere. `humanizeEnum` and the
  accounting reference tables produce it; sentences may still say "waiting for approval".
- A date reads "7 Sep 2026": `formatBusinessDate(value, 'short')` for a platform date,
  `formatInstant` for a moment in the organisation's time zone. Never show a raw `dd-MM-yyyy`.
  Only the current business date is written in full ("Monday, 7 September 2026"), where it is the
  subject: its own page and card, its dialogs, and a balance as of it.

## Accessibility

`HeaderActions` meets WCAG 2.2 AA, and 2.5.5 for target size:

- Its controls and menu items are at least 44 px high.
- The menu button is named "More actions for <record>". Arrow keys move through the menu, Escape
  closes it, and focus returns to the button, also after a dialog opened from the menu.
- When an action removes its own button, focus moves to the next action, or to the page's title.
- A skeleton announces "Loading page" once, and stops moving under `prefers-reduced-motion`.

## What checks this

ESLint (`eslint.config.mjs`, "UI patterns") fails on a button placed directly in a header, a disabled
action, a phone input that is not `PhoneField`, a vertical margin in a page or layout, and record tabs in a page. `HeaderActions` has no way
to pass a third button or a disabled action. In e2e, use `openHeaderMenu` and `headerMenuItem`
(`e2e/support/admin.ts`).
