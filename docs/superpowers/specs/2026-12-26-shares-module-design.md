# Shares in the frontend: design

Approved by the owner on 2026-12-26 with every recommendation, build order included. The screens are 33 low-fidelity boards (0 the map, 1.x
set-up, 2.x opening shares, 3.x accounts, 4.x requests, 5.x dividends); this document names them by number. The platform side is epic #551,
ADR 0064, on `main` at `b108b93e` (migration V108).

## Why

The platform keeps members' share capital, moves it and pays dividends on it, and nobody can reach any of it without a screen. Live tenants
wait on it: they post no opening balances until they can state each member's shares.

## Goals

- An institution states its share rules, its products and their terms, and a second person approves them.
- Members' opening shares are entered, or imported from a file, before the opening balance is submitted.
- An officer records a share payment and sees what it leaves. A member's shares are read in one place.
- Transfers, reversals, offsets and dividends are asked and decided on screen, each saying what it will do before it is done.

## Not goals

- No refund or withdrawal of shares: the law of both markets forbids it, and no screen suggests it.
- No request for a loan offset: Loans asks for one, once it exists. It is only read, rejected and withdrawn here.
- No members' self-service.

## Approaches

1. **A Shares module of its own**, opening on Accounts, with a Shares tab on the member's record. _Chosen._
2. **Shares inside Members.** One place for a member, but products, dividends and requests are the institution's work and would crowd it.
3. **Shares inside Accounting.** The money is there, but the officers who take payments hold no accounting permission.

## Where things live

| Boards     | Where                                                                               |
| ---------- | ----------------------------------------------------------------------------------- |
| 1.1, 1.2   | Administration, By-laws: a step "Shares and dividends"                              |
| 1.3 to 1.6 | `/shares/products`                                                                  |
| 2.1 to 2.3 | Accounting, an opening balance batch, tab "Members' shares"                         |
| 3.1 to 3.7 | `/shares/accounts` (the module's first page), and the member's record, tab "Shares" |
| 4.1 to 4.4 | `/shares/requests`: Transfers, Reversals, Loan offsets                              |
| 4.5        | `/shares/behind`                                                                    |
| 4.6        | an account of a member who died                                                     |
| 5.x        | `/shares/dividends`                                                                 |

## Decisions

- Recording a payment needs no second person. The one who posted a payment never reverses it (the platform refuses).
- A step that needs a second person sits behind an institution setting. Off, whoever asked may approve if they hold the approval permission.
  The screen offers the act the platform allows, and says so.
- The approver of a dividend sees the total tax and what members receive **before** approving. The platform gives both only after posting
  today, so it gets a small addition first.
- An imported file has no approval of its own: the opening balance's second person covers it.
- The refund rule is always "never". It is said as a note, never asked.
- A by-law the institution has not stated reads "Not stated", with what the platform then does. It is never shown as zero or as a guess.

## Build order

Each line is one or more small pull requests, stacked.

1. By-laws: the step "Shares and dividends".
2. The Shares module (navigation, Home card) and products.
3. Members' opening shares and the file import.
4. Accounts, payments, statement, the payout route, a reversal asked from a payment, and the member record's tab.
5. Requests, behind on shares, and what each nominee receives.
6. Platform: tax and payout totals before approval. Then the appropriation's dividend and the dividends themselves.

## What the platform does not give

Rows carry ids, not names; an account cannot be searched by its number; a product's row has no terms; transfers filter by status only; a
dividend's tax and net have no totals. Each is handled on screen by a bounded read or left out, and recorded in
`docs/backend-share-gaps.md` when the page that meets it is built.

## Left to the builder

File layout, the exact words, and how each list falls back when a name cannot be read.
