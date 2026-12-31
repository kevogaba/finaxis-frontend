# Backend deposit gaps

What the Deposits and savings workspace needs and the platform's deposit API does not give. The frontend does **not** change the
backend: each gap is handled in the UI and listed here so that it can be raised in the platform repository.

- **Evidence:** `kevogaba/finaxis-platform` `main` at `11aabf6e`, by reading the routes. No live probes.
- Entries are `DG-n`, **Open** until the platform closes them. Priorities: P1 blocks an honest screen, P2 has a
  workaround, P3 is a convenience.
- Each pull request of the module adds the gaps its own pages meet.
- Companion: [`superpowers/specs/2026-12-30-deposits-module-design.md`](superpowers/specs/2026-12-30-deposits-module-design.md).

## DG-1 (P2): no list of the rules that wait for approval (closed by the approvals list)

**Closed** by `GET /deposits/approvals` and its `/pending-count`, one list of every kind of deposit request that waits, with new rules among
them. Deploy the platform release that has it before the Approvals page: without it that page shows an error, and Home says it couldn't count.

## DG-2 (P2): the product lists carry no rules

They answer the code, name, kind and currency only, not the rates or whether the product is on offer.
**Workaround:** one read of a product's versions for each row, at most the page's size.

## DG-3 (P2): a product doesn't say which rules apply today

A version approved for a later day ends the one before it at once, although that one still applies until then.
**Workaround:** the version in force is found by date in the product's newest 100 versions. Older ones would be missed, which takes a
hundred later proposals.

## DG-4 (P1): the regulatory packs don't say yet which kinds of savings the law allows

`deposit_product_types_allowed` is in no pack version, so every rule proposed for a product is refused with
`regulatory.parameter_missing`. A platform administrator publishes it.
**Workaround:** the form says who can add it.

## DG-5 (P3): an account names its member by id only

Account lists, an account and its statement carry `member_id`, not the member's number or name.
**Workaround:** one member read for each row, at most the page's size. The member's name is left out for a reader who can't open members.

## DG-6 (P2): an account's own read leaves out what is held and what interest it earned

`GET .../{account_id}` answers the balance and what is available, which is never below zero, so a legal order for more than there is can't be
told from one for all of it. Interest earned and not yet added is on the statement only.
**Workaround:** the account's page reads one line of today's statement, which carries both.

## DG-7 (P3): one account of an opening batch can't be read by itself

`GET /deposits/savings-openings/{id}/lines` answers pages in the order of member numbers, and nothing narrows it to one account.
**Workaround:** the edit link carries the page of the list the account is on, with its product and old number, and the edit page reads that one
page. When the account has moved to another page meanwhile, it says so and links back to the list.

## DG-8 (P3): a withdrawal doesn't say where its money is

`GET /deposits/savings-withdrawals` carries `payout_id` but not the payout's state, and names the member by id only.
**Workaround:** one payout read for each row, for a reader who can open payouts, and one member read, each at most the page's size.

## DG-9 (P2): an account doesn't say that a request about it waits

Neither the account nor its list says so, and `GET /deposits/savings-account-requests` and its `bosa` twin filter by status only.
**Workaround:** the record looks for its own among the newest 100 that wait in the family. Past those it can't be sure, offers the acts, and
the platform refuses a second request, which the page explains.

## DG-10 (P3): one standing instruction can't be read by itself, and the list doesn't say how the last time went

`GET .../savings-accounts/{account_id}/standing-instructions` is the only read of an instruction, and it carries neither its last due date's
result nor anything to filter by.
**Workaround:** an instruction's page looks for it among the account's newest 100 and says so when it isn't there; the list reads the newest
day of each row, at most the page's size.

## DG-11 (P3): a payment of yearly interest doesn't say when it has ended

`POST .../bosa-interest-declarations/{id}/pay` starts a job, and the declaration is `PAYING` both while the job runs and after it, when
somebody is still owed. Nothing tells the two apart.
**Workaround:** the page follows a payment for 30 seconds and then shows what is still owed, with "Pay what is still owed", which never pays
anybody twice.

## DG-12 (P3): unclaimed savings don't say how much is at stake

`GET /deposits/unclaimed-savings` and a case itself carry `amount` only once the money left the account, no currency, and don't say when the
member used the account since. An account doesn't name its case either.
**Workaround:** one account read for each row, at most the page's size, and for a case. An account's page doesn't mention its case.

## DG-13 (P3): a refund doesn't say whom it went to, or where the money is

`GET /deposits/bosa-refunds` and its `savings` twin carry `nominee_id` without the name, and neither the payout nor its state. `SENT` stays
until a payout fails, so it doesn't say that the money arrived.
**Workaround:** one read of the related parties for each member with a nominee on the page, and a link to the member's payouts for who may
open them.
