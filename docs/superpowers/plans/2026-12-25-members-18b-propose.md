# Members 18b: propose a change to an admitted member

**Goal:** somebody who captures members corrects an admitted member's record from the record itself, and a second person decides on it.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md`. Platform at `ab99835`: `MemberChangeService.kt`,
`MemberChangeSections.kt`, `MemberChangeDocumentService.kt`.

## Decisions

- The small forms that edit a draft's sections are the ones that propose. They have the same address, and say "Propose change" and that a
  second person approves it. Whoever learned one has learned the other.
- This covers what everybody sees whole: name, branch, language, personal details, addresses, signatories and documents. Numbers,
  employment and related parties come with 18c, because their hidden values have to be typed again (MG-21).
- One form is one change. The platform takes several sections in one, but holds one change at a time, and a form of everything would break
  the eight-field rule.
- Only what differs is stated: a section that is what the record has refuses the whole change. When nothing differs, nothing is sent.
- Every change has room for files, because that can't be asked for later, and what an approval needs is known only then (MG-23). The change's
  page names what is missing beside the button that adds it.
- A document added from the record is a change of documents alone: it is proposed, then the file is sent. When the file is refused, the page
  says that the change is there without it. A retry finds the same change.
- The buttons are left out while another change waits. The record's header says why.
- Nothing on record is removed by a change: a new document takes the place of an old one, which the form asks for by name. There is one
  photo and one signature, so those are replaced without being asked.

## Tasks

- [x] `modules/members/changes/propose.ts`: who can propose, and the sections that differ.
- [x] The draft's forms and actions propose with `DraftRef.proposes`.
- [x] The files of a change: the form, the page, adding and removing.
- [x] The fake API's proposal and file routes.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- A draft is saved as before: `proposes` is sent only for an admitted member.
- A stale page is refused by the platform's version, not overwritten by the member read again.
- Only who proposed a change sees Add document and Remove on it.
