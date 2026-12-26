# Shares 3: members' opening shares

**Goal:** whoever prepares the opening balances states what each member had paid for shares, by hand or from a file,
and sees in each branch whether it equals the batch's share capital line.

**Spec:** `docs/superpowers/specs/2026-12-26-shares-module-design.md`, boards 2.1 to 2.3. Platform:
`ShareOpeningController.kt`, `ShareOpeningImportService.kt`, `docs/operations/opening-member-shares.md`.

**Needs:** the platform's `GET /share-openings/{batch}/totals`, which goes in with the totals of a dividend.

## Decisions

- It is a tab of the opening balance batch, so the batch record gets tabs: Lines, and Members' shares. The forms sit
  outside the tabs, as every form page does.
- Someone who reads the batch reads the tab. Only its maker changes it, and only as a draft: the same rule as the
  batch's own lines (`openingNextSteps`).
- One member is stated by their **number**, sent as a file of one row. The route for one member takes their id, which a
  person who prepares the books may not be able to look up.
- A file is always checked first, and only a file that passed is loaded. A check sends a new key every time: it writes
  nothing, and the same key would replay the earlier answer after a member was admitted meanwhile.
- The share capital of a branch is read from the batch's own lines. A reader without the chart of accounts sees the
  members' totals alone, with a sentence that says why (SG-5).
- Share capital is the one control account an opening may name, so the texts that refused every one of them change.

## Tasks

- [x] Contract, rules, file, schemas, actions, and their tests.
- [x] The tab, the row actions, the form for one member and the file form.
- [x] The opening balance texts and failures.
- [x] The fake API's routes, scenarios and specs.
- [x] `docs/backend-share-gaps.md` SG-5, AGENTS.md.
- [x] `pnpm check`, the browser specs of the pages touched (the full suite on CI), one commit, screenshots.

## Review focus

- A load whose answer was lost is retried under the same key; a refused file is checked again under a new one.
- A member number or product code with a comma or a line break can't add a second row to the one-row file.
- A branch with members and no share capital line, and the reverse, both show.
- A share capital line of the head office can never agree, because a member always counts in a branch.
