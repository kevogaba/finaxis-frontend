# Backend payment gaps

What the Payments workspace needs and the platform's payments API does not give. Each gap is handled in the UI and
listed here so that it can be raised in the platform repository.

- **Evidence:** `kevogaba/finaxis-platform` `main` at `c7e4902e`, by reading the payments routes. No live probes.
- Entries are `PG-n`, **Open** until the platform closes them. Priorities: P1 blocks an honest screen, P2 has a
  workaround, P3 is a convenience.
- The owner approved six additions to the platform (2026-12-27), each made just before the screens that use it: they are in
  the design, not here.
- Each pull request of the module adds the gaps its own pages meet.
- Companion: [`superpowers/specs/2026-12-27-payments-module-design.md`](superpowers/specs/2026-12-27-payments-module-design.md).

## PG-1 (P3): a file layout doesn't say who uses it

`GET /tenant/payment-file-profiles` answers the layout only, and the accounts can't be filtered by their layout.
**Workaround:** the list has no "Used by" column, and a layout that is still used says so when somebody retires it
(`payments.file_profile_in_use`).

## PG-2 (P3): a layout can't be tried on a file before it is saved

**Workaround:** the form reads a sample in the browser, by the platform's own rules (`DelimitedText`,
`CsvStatementReader`), ported to `modules/payments/file-layouts/file-layout-sample.ts`. A change to those rules on the platform is
made there too. A sample is never sent.
