# Deposits 13: yearly interest on member deposits

**Goal:** a SACCO declares the interest its members agreed to for a year, a second person approves it, and members are paid once the general
meeting's minute is attached.

**Spec:** `docs/superpowers/specs/2026-12-30-deposits-module-design.md`, boards 6.1 to 6.6. Platform #593 (ADR 0068 N6).

## Decisions

- One menu entry, "Yearly interest", with two tabs: the years, and the rate for people who leave before the year's own rate is declared.
- The form asks for the product, the year and the rate. A surplus is asked only where the by-laws in force ask for one or one is set aside; the
  by-laws of the year itself decide, and the platform says so when they differ.
- An approver sees the tax and what members get first. Without those totals, or while the pack has no tax, Approve isn't offered.
- Until members are paid, the record shows three steps: recorded in the books, the minute, members paid.
- Paying is followed for 30 seconds (DG-11). What couldn't go its way stays owed, is listed under Members, and is paid by asking again.
- It is undone only before the first payment, and never by whoever approved it.
- The appropriation form gains the amount set aside for this interest, which nothing offered yet.

## Tasks

- [x] The appropriation's line for deposit interest.
- [x] The lists, the two forms, the record, its members and its minute.
- [x] Its kind on the approvals page and its switch in Settings.
- [x] The fake API, its scenarios and the browser specs.
- [ ] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- No path pays anybody before the minute is attached or while the pack has no tax.
- An appropriation that has the new line still opens and saves its other parts.
