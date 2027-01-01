# Loans in the frontend: design

Approved by the owner on 2026-12-31 with every recommendation, build order included. The screens are 58 low-fidelity boards; this
document names them by number. The platform side is epic #603, ADR 0069, all of it on the platform's `main` at `55ceec2` (last migration
V148). The contract is the platform's `docs/api/foundation-api.md`.

## Why

A SACCO exists to lend to its members. The platform takes an application through its checks and decisions, pays the loan out, works out
interest each day and takes repayments. Nobody can work with any of it without a screen.

## Goals

- An institution defines its loan products, who decides on which amounts, who its insiders are and its core capital, each approved by a
  second person.
- An officer works out a loan with the member at the counter, writes the application down and submits it.
- Whoever decides sees the member, what the checks found and why, and decides once. The page says who may not decide, and why.
- Finance attaches the signed agreement and pays the loan out, knowing beforehand what the member gets.
- Branch staff see what a loan owes, what is due next and who is late.
- Loans that already run are brought in with the opening balances.

## Not goals

- No cash payout of a loan, on any page.
- No setting that lets one person both write down and decide a loan, or both decide and pay it out.
- No guarantors, collateral, loan classes, provisions or collection work: the platform doesn't have them yet.
- No members' self-service. Members who apply online are the platform's epic #911; an application only shows where it came from.

## Approaches

1. **One module, "Loans", with one menu for the whole life of a loan.** Everything about lending is in one place, and each person uses two
   or three items of the menu. _Chosen._
2. **Two modules, Applications and Loans.** Shorter menus, but an application becomes a loan, and officers would switch between the two all
   day.
3. **Loans inside Deposits and savings.** Fewer modules, but different people and permissions, and a menu of fourteen items.

## Where things live

| Boards        | Where                                                                                         |
| ------------- | --------------------------------------------------------------------------------------------- |
| 1.1           | Administration, By-laws: a step "Loans"                                                       |
| 1.2-1.8       | `/loans/products`, with the calculator at `/loans/calculator`                                 |
| 1.9-1.11      | `/loans/approval-rules`                                                                       |
| 1.12-1.14     | `/loans/insiders` and `/loans/core-capital`, one menu item                                    |
| 2.x, 3.x, 4.x | `/loans/applications`: applying, deciding, the agreement and the payout                       |
| 5.x           | `/loans/accounts`, `/loans/late`, a Loans tab on the member's record, and Payments' Take cash |
| 6.x           | The loan's own pages, and `/loans/approvals`                                                  |
| 7.x           | Accounting's opening balance batch: a Loans tab; an exit's part is on the member's record     |

## Decisions

- Decisions on a loan sit under Applications ("Waiting for me"). Everything else that waits for a second person, waivers, loans paid from
  deposits or shares and the set-up, is one list, Approvals.
- Who may not decide or pay out is the platform's rule and no setting changes it: whoever wrote an application down or submitted it never
  decides; whoever approved it last, the member, those who sign for them and their relatives never pay it out. The person who wrote it
  down may pay it out. The page says so in words before anybody tries.
- A person with no limit for approving loans approves nothing, and the page says so.
- A product may ask for guarantors or property. Its rules say plainly that neither can be confirmed yet, so its applications stop there.
- The loan agreement prints its figures from the browser. The institution attaches its own conditions and the signed copy.
- Printed papers carry the member's number, never the name.
- A by-law the institution has not stated reads "Not stated", with what then holds.
- A legal value that no regulatory pack states yet is named as the reason when the platform refuses for want of it.

## Build order

Each line is one or more small pull requests, stacked.

1. By-laws: the step "Loans". The module (navigation, Home card), products with their rules, the calculator.
2. Approval rules, insiders, core capital.
3. Loans that already run: the loan's pages, late loans, the member's tab, opening balances, taking cash.
4. Applications up to submitting.
5. Decisions.
6. The agreement and the payout.
7. Changing a loan, paying one from deposits or shares, waivers, Approvals, exits.

## Platform additions

All read-only, each made just before the screens that need it: the applications that wait for the reader's decision; one list of the other
loan approvals; finding a loan by its number and by product; what a payout would give today; the next instalment on each loan; what
repaying early would change; the totals of late loans.

## What the platform does not give

Recorded in `docs/backend-lending-gaps.md` when the page that meets it is built.

## Left to the builder

File layout, the exact words, and how each list falls back when a name cannot be read.
