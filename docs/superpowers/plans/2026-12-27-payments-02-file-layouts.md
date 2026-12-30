# Payments 2: the Payments module, and file layouts

**Goal:** the Payments workspace opens, and an institution describes how each bank, mobile money provider and employer lays out
its files, trying it on a sample before anything is saved.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, boards 1.4 and 1.5. Platform #568 (V113),
`FileProfileController`, `FileLayoutRules`, `CsvStatementReader`.

## Decisions

- `/payments` is a workspace wired as Shares is. It opens on File layouts until Bank accounts comes with the next pull request, and
  is read tenant-wide on `settlement_account.view`.
- All seventeen permissions of V113 to V116 join the fake catalogue and the view pairs, so the role pages know them.
- A sample is optional. It stays in the browser: it may name people. It fills in the separator, the lines to skip, the date and the
  number marks, and the last step shows its lines as they would be read, with the lines that would refuse the file.
- The direction of a statement is worked out from the columns chosen, not asked.
- A layout never changes, so there is no edit: a new one is added and the old one retired.
- `DraftWizard` gained `wide` and `onContinue`, for a step of rows that the step before prepares.

## Tasks

- [x] The workspace: shell, Home, sign-in destination, permissions and the catalogue.
- [x] Contract, form rules, the sample's reader, and their tests.
- [x] The list, the record with Retire, and the form.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- The sample's reader answers as the platform's does: quotes, footer, a repeated heading, a line passed over.
- Nothing of a sample reaches the server.
- Changing what the file is for, or how it is written, keeps the columns that still fit.
