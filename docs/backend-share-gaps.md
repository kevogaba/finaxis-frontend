# Backend share gaps

What the Shares workspace needs and the platform's share API does not give. The frontend does **not** change the
backend: each gap is handled in the UI and listed here so that it can be raised in the platform repository.

- **Evidence:** `kevogaba/finaxis-platform` `main` at `b108b93e`, by reading the share product routes. No live probes.
- Entries are `SG-n`, **Open** until the platform closes them. Priorities: P1 blocks an honest screen, P2 has a
  workaround, P3 is a convenience.
- **No issue has been opened for any of these.** The owner decides which are.
- Each pull request of the module adds the gaps its own pages meet.
- Companion: [`superpowers/specs/2026-12-26-shares-module-design.md`](superpowers/specs/2026-12-26-shares-module-design.md).

## SG-1 (P2): no list of the terms that wait for approval

`GET /tenant/share-products/{id}/versions` lists one product's versions and takes no status. An approver can't
be told how many wait across products, so Home's Shares card shows no count.
**Workaround:** the products list shows each product's newest version and its status.

## SG-2 (P2): the product list carries no terms

`GET /tenant/share-products` answers the code, name, type and currency only.
**Workaround:** one read of one version for each row, at most the page's size.

## SG-3 (P2): a product doesn't say which terms are approved or waiting

**Workaround:** they are found in the product's newest 100 versions. Approved terms older than those would be missed,
which takes a hundred later proposals.

## SG-4 (P1): the regulatory packs don't state the share rules yet

`compulsory_shares_seizable` and `share_terms_increase_requires_approval` are in no pack version, so the terms that
need them are refused with `regulatory.parameter_missing`: compulsory shares that can pay an unpaid loan, and a higher
price or minimum without the regulator's reference. A platform administrator publishes them
(`docs/operations/publish-share-keys.md` in the platform repository).
**Workaround:** the form says who can add them.

## SG-5 (P3): an opening batch's lines can't be filtered by account

`GET /accounting/opening-balances/{id}/lines` takes a page and a size only, so the share capital lines are found by
reading all of the batch's lines (at most 2,000, in pages of 100). The share capital accounts themselves are found in
the chart, which not every reader of the batch may open.
**Workaround:** both reads run on the Members' shares tab, and without the chart the members' totals stand alone.

## SG-6 (P3): a statement's lines carry no reference

`GET /share-accounts/{id}/statement` answers each movement's type, date, amount and balance, but not its
`source_reference`, so a receipt number can't be matched on a statement.
**Workaround:** the account's Overview lists the same movements with their references.

## SG-7 (P1): share accounts name their member by id only, and can't be found by number

`GET /share-accounts` answers `member_id`, with no name and no member number, and filters by that id, not by an account
number or a name.
**Workaround:** one member read for each row, at most the page's size. A person starts from the member's record, whose
Shares tab lists their accounts, or narrows the list by product, branch and status.

## SG-8 (P2): a request says little about what it is about

A reversal answers its `share_movement_id` with no amount, date or receipt number, and no route reads one movement by its
id. `GET /share-transfers`, `/share-reversals` and `/share-offsets` filter by status only, so a branch's or a member's own
requests can't be listed.
**Workaround:** the payment is looked for in the account's newest 100 movements. When it isn't there, the page links to
the account instead of stating an amount.

## SG-9 (P3): a nominee's part names nobody

`GET /share-accounts/{id}/nominee-parts` answers each nominee's `related_party_id`, percentage and amount, with no name, and
doesn't say which parts have been transferred, only how much in all.
**Workaround:** the names come from the member's related parties, for a reader who can view members. Whoever asks for the
transfers keeps track of whose part is done.

## SG-10 (P3): which appropriations hold a dividend can't be asked for

`GET /accounting/surplus-appropriations` has no filter for a `DIVIDEND` line and its rows name no lines. A dividend also
doesn't say whether a payout is still running, or when the last one ended.
**Workaround:** the form that declares one reads the newest 10 posted appropriations one by one and offers those with a
dividend line. After Pay out, the page follows the dividend for 30 seconds.
