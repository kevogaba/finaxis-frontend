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

## PG-3 (P2): an account doesn't say how much is on it

`GET /tenant/settlement-accounts` answers no balance and no date of the last statement. **Workaround:** the list leaves both
columns of the design out. An approved account's own page reads the balance (`GET .../{id}/float`, platform #576), and the
Statements tab says when each account's last statement was.

## PG-4 (P3): the accounts can be filtered by their status only

**Workaround:** the list has no filter by kind or branch.

## PG-5 (P3): nobody can read an account number in full

The platform masks it for every reader, so the design's "Show in full" is left out. **Workaround:** the record shows the last
digits, enough to tell two accounts apart.

## PG-6 (P2): the list of tills doesn't say who holds each

`GET /tills` answers neither the open session nor its holder. **Workaround:** the list reads the newest day of each till on the
page, one read a row. A `holder` and the session's status on each row would replace them.

## PG-7 (P2): cash between tills carries ids only

`GET /cash-transfers` answers the ids of both tills and of the people. **Workaround:** the pages read each till once, at most two a
row, and name the people as every other record does. A till at a branch the reader can't view shows as "A till you can't view".

## PG-8 (P3): a movement doesn't say what the till held after it

The design's "In the till" column needs a running balance, which `GET /till-sessions/{id}/movements` doesn't answer, and a page
can't work it out without every movement before it. **Workaround:** the column is left out, and the figures above the table say what
the till holds now.

## PG-9 (P3): no list of the tills somebody can open

`GET /tills` can't be filtered to the tills nobody has open. **Workaround:** the form looks at the first 50 tills in use, of the
selected branch where there is one, and reads the newest day of each. A till taken meanwhile is refused at the field.

## PG-10 (P2): the list of receipts names nobody

`GET /receipts` answers the ids of the member or employer. **Workaround:** the list reads each one on the page once, at most the
page's size.

## PG-11 (P2): who records money can't always choose where it is

`POST /receipts` checks `receipt.record` at the account's branch, but the accounts are listed for `settlement_account.view`
tenant-wide only. **Workaround:** Record money received is offered to who holds both, and its accounts are those of the
branches where they may record.

## PG-12 (P3): a cheque and its receipt name less than a reader needs

`GET /cheques` answers the member's id, never their name, and `GET /receipts/{id}` doesn't say which cheque it came from.
**Workaround:** the list reads each member on the page once, and a receipt shows the cheque's number, read out of its reference,
with no link to the cheque.

## PG-13 (P3): the approvals above a limit can't be asked for one till's day

`GET /teller-approvals` filters by status only, and a row has the session's id, not the till's name. **Workaround:** My till reads the
newest 100 approved and the newest 100 waiting, and keeps those of its own session; the list shows who asked, and the record names
the till.

## PG-14 (P3): a request to undo names only its receipt

`GET /receipt-reversals` answers the receipt's id, without its number, amount, branch or member, and there is no read of one request.
**Workaround:** the list reads each receipt on the page, then its member, and a request is shown and decided on its receipt's page,
found with `?receipt_id=` (added for this page).

## PG-15 (P3): one payout account can't be read by itself

`GET /members/{id}/payout-accounts` lists a member's accounts and `.../details` opens a waiting one, but nothing answers one account.
**Workaround:** an account's page finds it among the member's newest 100.

## PG-16 (P3): a cheque can't be found by its payout

`GET /cheques` filters by member, account, branch and status, not by payout, and a payout doesn't name its cheque. **Workaround:** a
payout's page looks for it among the newest 100 cheques written for its member.

## PG-17 (P3): the list of differences names no amount

`GET /reconciliation-exceptions` answers the IDs of the statement's line and of what we recorded, without their amount, reference or
direction. **Workaround:** the list reads each difference on the page once, with the receipt or payout it is about.

## PG-18 (P3): the list of unidentified money doesn't say what came with it

`GET /suspense-items` answers the receipt's id, without its reference, what the payer wrote or the account it came to, and it doesn't say
whether an answer waits for a decision. Nothing finds an item by its receipt. **Workaround:** the list reads the receipt and the item of
each row once, and a receipt links to the list, not to its own item.

## PG-19 (P3): a movement to or from the bank says little about its sending and arriving

`GET /treasury-transfers` filters by one status and one date only, and its answer doesn't say who sent the money or when, though that
person may not call it off. Nothing finds an account's open statement lines by amount. **Workaround:** the page shows the sending by its
journal, the platform refuses whoever sent it, and a person confirms an arrival from the lines of that amount in the account's newest
10 statements (100 lines each).

## PG-20 (P3): a deduction list doesn't say how many people are on it

`GET /checkoff-cycles` counts the lines of a list (`line_count`), one for each thing a member pays, not its people. A line has no name, and
the payroll number is only in the file. **Workaround:** the page says "lines", and reads each member on the page once for their name.

## PG-21 (P3): an employer's receipt doesn't say which file it explains

`GET /receipts` answers an employer's payments, also those that already explain another file, and a file is found only by its month.
**Workaround:** the payment form offers the newest 20, and the platform refuses one that is used, which the form says under the payment.

## PG-22 (P3): the payouts a teller can pay can't be listed together

A savings withdrawal in cash (platform #595) has `teller_decides` and is paid while it is `PENDING`, but `GET /payouts` filters by one
status and not by `teller_decides`. **Workaround:** the teller's page reads the approved ones as a paginated list, and looks for savings
among the newest 100 cash payouts that wait, saying so when there are more. Finding the member first shows all of theirs.
