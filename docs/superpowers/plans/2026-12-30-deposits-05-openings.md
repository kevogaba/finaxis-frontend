# Deposits 5: opening balances and their import

**Goal:** a society that moves in states what each member's deposits and savings held, one by one or from a file.

**Spec:** `docs/superpowers/specs/2026-12-30-deposits-module-design.md`, the boards about opening balances. Platform #591 (`V129`), #596
(`V133`) and #601.

## Decisions

- Two more tabs of Accounting's opening batch, beside Members' shares: Member deposits and Savings. The batch's maker and approver find
  everything that must agree in one place.
- What shares already had is made general, not copied: the comparison by branch, the file guide, the check and load of a file, and the form's
  page live in `modules/accounting/opening-balances` and serve all three.
- Savings compare twice: the balances, and the interest owed on them, which has a control account of its own.
- Member deposits are added on one form of four fields and changed in a dialog, as shares are. A savings account may have ten, so it is added in
  two steps and changed on a page of its own.
- The product decides what is asked. A fixed deposit needs its rate, both days and what happens when it ends; a call deposit its rate and start.
  What was typed for another product is dropped, never sent.
- A file is checked first, and loaded whole or not at all. Problems are named by row, in words.
- Somebody who may prepare a batch but reads neither members nor products types the member number and the product code. The account then goes
  as a file of one row, which is the platform's own way to match both.

## Tasks

- [x] The general parts, with shares moved onto them.
- [x] Contract, rules, schemas, the file's columns and the messages for its rows, with their tests.
- [x] The two tabs, the forms and the import pages.
- [x] What the opening balances say about control accounts, and why a batch can't be submitted or reversed.
- [x] The fake API's routes and scenarios, and the browser specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Shares behave as before.
- An account is replaced or removed by its product and old number, never another of the same member.
- Interest that no branch owes is not shown as missing.
