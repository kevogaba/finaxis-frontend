# Payments 17: statements

**Goal:** a person imports what a bank or a mobile money service says happened, and sees what became of each line.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 5 (boards 5.1 to 5.4). Platform #571 and #579
(V115, V121), which are merged, and its PR 884 for the larger files.

## Decisions

- Statements is an item of the Payments menu, for `statement.view` held for the whole institution: the platform checks it tenant-wide.
- The list starts with the accounts that owe a statement today, because the day can't end without one. "Imported" means what the platform
  asks: a file that was read covers today.
- The dates start at today's business date. A file may overlap an earlier one: the platform keeps a transaction once.
- The platform reads a file after it answers, so the file's page follows it. Matching runs after that and says nothing when it ends, so the
  page asks for a reload instead of refreshing for ever.
- A refused file is explained line by line, in words, with what to do about each. Nothing of what the lines said is kept, so none is shown.
- A file goes through a Server Action like every other upload. The app's limit rises from 5.5 MB to 10.5 MB for it. A platform without its
  PR 884 takes 5 MB and 50,000 lines, and the form then says that the file is too large.

## Tasks

- [x] Contract, query, rules, form, service, Server Actions, and their tests.
- [x] The list, the form, the statement's page, and the menu.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- What names a payer is shown only on the statement's own page, never in an address.
- A reader without a view of the accounts still sees the statements, by the account's short ID.
