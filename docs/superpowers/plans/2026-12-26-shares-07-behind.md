# Shares 7: behind on shares, and a dead member's nominees

**Goal:** staff see who is behind with their compulsory shares, and what each nominee of a member who died receives.

**Spec:** `docs/superpowers/specs/2026-12-26-shares-module-design.md`, boards 4.5 and 4.6. Platform:
`ShareBuildupController.kt`, `ShareNomineeController.kt`.

## Decisions

- The list is read only. The platform writes to these members itself, once for each date missed, and the page says so.
- The platform looks through a bounded number of members for each page, so a page can be short, or empty, with more to
  come. The page says there are more to check, never that nobody is behind.
- The nominees' parts are a section of the account's Overview, not a page: they are about that account alone.
- Only the account of a member who is leaving asks for the parts, and the platform's refusal
  (`shares.member_not_deceased`) means the member leaves for another reason, so nothing is shown.
- Each part is one ordinary transfer. The link opens the transfer form, which finds the person by number or name: a
  nominee is a name on the member's record, not a member.

## Tasks

- [x] The contracts, the query, the rules and their tests.
- [x] The list, its place in the menu and on Home, and the nominees' section.
- [x] The fake API's routes, scenarios and specs.
- [x] AGENTS.md, README and SG-9.
- [x] `pnpm check`, the browser specs of the pages touched (the full suite on CI), one commit, screenshots.

## Review focus

- An empty page that still has a next one.
- A branch-scoped reader sees their branches' members, with a note.
- Nominees who don't add up to 100%: the page says what goes to nobody.
- Without `member.view`, members and nominees show numbers and short ids, never a blank.
