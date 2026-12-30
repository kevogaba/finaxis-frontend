# Payments in the frontend: design

Approved by the owner on 2026-12-27 with every recommendation, build order included. The screens are 58 low-fidelity boards (0 the map,
1.x set-up, 2.x tills, 3.x receipts, 4.x payouts, 5.x statements, 6.x check-off, 7.x approvals and the end of the day); this document
names them by number. The platform side is epic #566, ADR 0067. Its first five parts (#568 to #572: settlement accounts, file layouts,
allocation, tills, statements, payouts) are on `main` at `c7e4902e`; the rest waits in pull requests stacked on it, up to #584.

## Why

A member's money reaches a SACCO in cash, by bank, by mobile money, by cheque and from an employer's payroll. The platform records it once,
shares it out over what the member owes and proves every channel against the ledger each day. Nobody can do any of it without a screen.

## Goals

- An institution states where its money is kept, how its files are laid out and how a payment is used, and a second person approves it.
- A teller opens a till, takes and pays cash from it, counts it and closes it, on one screen.
- An officer sees what a payment will pay **before** recording it, and prints a receipt after.
- Payouts, bank statements, money nobody recognises and an employer's deductions are worked through to the end, each step saying what it does.
- The person who ends the day sees what holds it open, and where to go.

## Not goals

- No live connection to a bank or a mobile-money provider: files and people carry the data.
- No members' self-service.
- No account to withdraw from. Savings, and asking for a withdrawal, are epic #585's; what they need of the till is below.

## Approaches

1. **A Payments module of its own**, whose first page fits the person: the open till for a teller, receipts for an officer. _Chosen._
2. **Payments inside Accounting.** The ledger is there, but tellers hold no accounting permission.
3. **A Teller module beside a Payments module.** Two short menus, but a receipt, its till and its bank line would sit in different places.

## Where things live

| Boards   | Where                                                                                                                  |
| -------- | ---------------------------------------------------------------------------------------------------------------------- |
| 1.1, 1.6 | Administration, By-laws: a step "Payments"                                                                             |
| 1.x      | `/payments/accounts` (bank accounts and floats), `/payments/file-layouts`                                              |
| 2.x      | `/payments/till` (my till), `/payments/tills`, `/payments/cash-transfers`                                              |
| 3.x      | `/payments/receipts`                                                                                                   |
| 4.x      | `/payments/payouts`, and the member's record for where they are paid                                                   |
| 5.x      | `/payments/statements`                                                                                                 |
| 6.x      | `/payments/check-off`                                                                                                  |
| 7.x      | `/payments/approvals`; the end of the day stays on Administration's business date; the switch to receipts is a setting |

## One till for money in and money out

A deposit-taking SACCO uses the same till for deposits and withdrawals (owner, 2026-12-27). Epic #585 is not built, so its names may move,
but its design adds no till of its own:

- A deposit is an ordinary receipt into the open session, with the savings account as one more thing the money can pay.
- A withdrawal is asked on the savings account and becomes a cash payout, which the teller pays from the same open session.
- One count at the end of the day covers both, against one expected amount.

So the till screen is drawn from the start with **Take cash** and **Pay cash** side by side, one list of the day's movements in both
directions and one expected balance. Until savings exist, Pay cash serves dividends and refunds. What can be paid into is read from the
platform's answer, never listed in the code, so a savings account appears without a change here. Non-withdrawable deposits can be paid
into and never offer a withdrawal.

A cash withdrawal of savings needs a second person only above the teller's own limit (owner, 2026-12-27). A teller with no limit set needs
one for every withdrawal. Within the limit the teller pays at once. Other cash payouts keep the approval they have.

## Decisions

- A step that needs a second person sits behind an institution setting. Off, whoever asked may approve if they hold the approval permission.
  The screen offers the act the platform allows, and says so.
- One Approvals page for the whole module, not one for each kind.
- Unpaid people on an employer's list are named by the employer's own file, or by everyone a filter finds, never one page at a time.
- At a cash payout the screen reminds the teller to check the person's ID. Nothing about it is stored.
- A receipt prints from the browser, on an 80 mm slip or A4, with the member's number and never their name.
- A bank account number is typed once and shown masked for good: the platform never answers it in full.
- A by-law the institution has not stated reads "Not stated", with what the platform then does.

## Build order

Each line is one or more small pull requests, stacked.

1. By-laws: the step "Payments". The module (navigation, Home card), file layouts, bank accounts and floats.
2. Tills and the cash moved between them.
3. Taking cash, receipts, money held for a member, cheques received, undoing a receipt.
4. Where members are paid, payouts, their files, cheques written.
5. Statements, differences, money nobody recognises, the bank's own movements.
6. Check-off.
7. Approvals, the end of the day, then the switch to receipts, which comes last because it cannot be taken back.

## Platform additions

Each is made just before the screens that need it: what a payment would pay before it is recorded; my open till with the day's totals; one
list of what waits for approval; naming the unpaid by file or filter; totals for each check-off result, and how far the crediting is; finding
a receipt or a payout by its number.

## What the platform does not give

Recorded in `docs/backend-payment-gaps.md` when the page that meets it is built. Known now: files go up to 10 MiB, above the 5.5 MB this app
takes in a Server Action, so statements and employers' files need an upload route of their own; crediting a list of 98,000 people takes about
47 minutes and holds the day open, so its page follows the work instead of waiting for it.

## Left to the builder

File layout, the exact words, and how each list falls back when a name cannot be read.
