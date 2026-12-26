# Members 18c: propose a change to values a record hides

**Goal:** somebody who captures members corrects an admitted member's numbers, contacts, employment, next of kin, nominees and beneficiaries.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md`; gap MG-21. Platform at `ab99835`: `MemberChangeSections.kt`,
`MemberIdentifiers.kt` (`mask`), `MemberRelatedParties.kt` (`masked`).

## Decisions

- A change states a set whole, and part of the set is hidden from everybody after admission. So each form has the one entry it is about,
  then a step that asks for every hidden value that stays, at most eight fields to a step.
- A mask keeps a value's length and its end. The form refuses what can't be the value behind its mask, before a slip becomes a change.
  The platform has the last word: it says when nothing differs, and the change's page shows what does.
- A mask is never sent as a value. The Server Action reads the set again, takes from the form only what the form showed, and refuses a hidden
  value that wasn't typed or a set that moved on.
- One number or contact is a page of its own here. A draft keeps its one form, because its author sees every value.
- A hidden value of the entry itself starts empty, and its field says what is on record. Left blank it is taken off, where it may be.
- A member's nominees share exactly 100.00, or the change is refused at approval (MG-23). So the shares are changed together: when a nominee is
  added, taken off or given another share, every nominee's share is on the page.
- Taking an entry off is a page and not a question, because what stays has to be typed again.

## Tasks

- [x] `modules/members/changes/kept.ts`: what is hidden, and whether a typed value can be the one on record.
- [x] `set-change-actions.ts`: propose an identifier, an employment and a related party.
- [x] The three forms on `SetChangeFrame`, their pages, and the buttons on the record's tabs.
- [x] The fake API takes the three sets in a change, by the same rules as for a draft.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- No path sends a masked value, and no hidden value reaches a URL or a log line.
- A draft's forms and refusals are as before.
- Somebody whose details the form didn't show is stated exactly as recorded.
