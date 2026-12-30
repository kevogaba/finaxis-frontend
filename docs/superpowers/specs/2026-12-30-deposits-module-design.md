# Deposits and savings in the frontend: design

Approved by the owner on 2026-12-30 with every recommendation, build order included. The screens are 50 low-fidelity boards; this
document names them by number. The platform side is epic #585, ADR 0068, all of it on the platform's `main` at `11aabf6e` (last migration
V136). The contract is the platform's `docs/api/foundation-api.md`.

## Why

A SACCO keeps two kinds of money for its members. **Member deposits (BOSA)** are paid in each month, back the member's loans and are never
withdrawn, only refunded when the member leaves. **Savings (FOSA)** are paid in and taken out. The platform keeps both; nobody can work with
either without a screen.

## Goals

- An institution defines its deposit and savings products, and a second person approves their terms.
- An officer opens an account, sees what the member holds, what may leave it and why the rest may not, and prints a statement.
- A teller pays out savings from an open till in one step, with the same count at the end of the day.
- Yearly interest on deposits is worked out, decided and paid, and whoever approves it sees the tax and what members get first.
- What waits for a second person is in one list.

## Not goals

- No withdrawal of member deposits, on any page.
- No loan. An offset of a loan is read, rejected or taken back here; the lending module will ask for and approve it.
- No members' self-service.

## Approaches

1. **One module, with the two families in tabs of their own.** One menu, and no page ever mixes the two. _Chosen._
2. **Two modules, Deposits and Savings.** Clean, but nearly every page twice, and a member's money in two places.
3. **One list of accounts with a family column.** Shortest, but a reader with one family's permission would see half a list with no reason.

## Where things live

| Boards  | Where                                                                                                    |
| ------- | -------------------------------------------------------------------------------------------------------- |
| 1.1     | Administration, By-laws: a step "Deposits and savings"                                                   |
| 1.2-1.6 | `/deposits/products`                                                                                     |
| 2.x     | `/deposits/accounts`, and a Deposits tab on the member's record                                          |
| 3.x     | `/deposits/withdrawals`, the account's own pages, and the teller's own till (`/payments/till`)           |
| 4.x     | A savings account's fixed or call deposit                                                                |
| 5.x     | `/deposits/approvals`, and the account's requests and holds                                              |
| 6.x     | `/deposits/interest`                                                                                     |
| 7.x     | `/deposits/behind`, `/deposits/unclaimed`, `/deposits/refunds`; an exit's part is on the member's record |
| 8.x     | Accounting's opening balance batch: one tab for each family                                              |

## Decisions

- The families are named "Member deposits (BOSA)" and "Savings (FOSA)" everywhere. Each has its own permissions, so each is a tab that is
  left out for a reader without them.
- What may leave an account is the platform's `available`, never the balance. The page shows both when they differ.
- A step that needs a second person sits behind an institution setting. Off, whoever asked may approve if they hold the approval permission.
- Opening an account needs no second person, as on the platform.
- A teller asks for a withdrawal and pays the cash in one step. It needs a second person only above the teller's own limit, and always when
  the teller has no limit.
- The reminder to check the person's identity document is shown and never stored.
- A printed statement carries the member number, never the name.
- A by-law the institution has not stated reads "Not stated", with what the platform then does.

## Build order

Each line is one or more small pull requests, stacked.

1. By-laws: the step "Deposits and savings". The module (navigation, Home card) and products with their terms.
2. Accounts, the member's Deposits tab, statements.
3. Opening balances and their import.
4. Withdrawals, notice, transfers, paying what a member owes, the till.
5. Requests, holds and approvals.
6. Fixed and call deposits, standing instructions.
7. Members behind with their deposits, yearly interest, daily interest.
8. Unclaimed savings, members who leave, refunds, loan offsets.

## Platform additions

All read-only, each made just before the screens that need it: one list of what waits for approval; what a withdrawal would do before it is
made; what ending a fixed deposit early would cost; the tax and what members get before yearly interest is approved; finding an account by its
number, with lists filtered by member.

## What the platform does not give

Recorded in `docs/backend-deposit-gaps.md` when the page that meets it is built.

## Left to the builder

File layout, the exact words, and how each list falls back when a name cannot be read.
