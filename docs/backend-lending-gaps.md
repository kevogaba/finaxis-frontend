# Backend lending gaps

What the Loans workspace needs and the platform's lending API does not give. The frontend does **not** change the backend: each gap is
handled in the UI and listed here so that it can be raised in the platform repository.

- **Evidence:** `kevogaba/finaxis-platform` `main` at `55ceec2`, by reading the routes. No live probes.
- Entries are `LG-n`, **Open** until the platform closes them. Priorities: P1 blocks an honest screen, P2 has a
  workaround, P3 is a convenience.
- Each pull request of the module adds the gaps its own pages meet.
- Companion: [`superpowers/specs/2026-12-31-lending-module-design.md`](superpowers/specs/2026-12-31-lending-module-design.md).

## LG-1 (P2): the product list carries no rules

It answers the code, name and currency, and the ids of the version in force and of the one that waits, not the amounts or the rate.
**Workaround:** for each row, one read of its newest 100 versions, which also tells what starts next and what waits, and one of the
version in force when it is older than those.

## LG-2 (P1): guarantors and property can't be confirmed

A product may ask for them, and an application then waits at the security stage (`lending.security_provider_missing`) until the platform
has a provider for each. **Workaround:** the form, the list and the product say so before anybody relies on it.

## LG-3 (P2): the regulatory packs state no value for loans yet

The longest term, the single borrower limit and the rest of the loan keys are in no pack version, so a product can be approved that the
law would not allow once they are published. **Workaround:** the form says that the law may allow less.

## LG-4 (P2): a loan carries its member's id and no name or number

The list and the record name neither the member nor their number. **Workaround:** one member read for each row, at most the page's size;
a reader who can't view members sees a short id.

## LG-5 (P3): late loans can't be listed by how late they are

`GET /loans?late=true` answers the newest loan first, and takes no order. **Workaround:** the totals of each step open the list narrowed to
that step, so the latest ones are one press away.

## LG-6 (P3): one loan of an opening batch can't be read

`/loan-openings/{batch}/lines` has a list and no read of one line, and it can't be searched. **Workaround:** the edit page looks for the loan
on the page of the list it was opened from, and says so when it has moved.

## LG-7 (P2): the list of applications doesn't say where each one waits

`GET /loan-applications` filters by the open stage and answers none. **Workaround:** one read of each application under review on the page,
at most the page's size.

## LG-8 (P3): nothing lists what a loan may be used for

A pack can require the economic activity a loan is for, as free text of a closed code, and no route tells which codes the regulator uses.
**Workaround:** the form offers ten common activities of its own, and shows any other code in words.

## LG-9 (P3): a step doesn't say what its people may do there

`GET /api/v1/loan-applications/{id}` names each step's kind, its votes and its decisions, but not whether a failed check may be set aside at it,
whether one no ends it, or which branch decides. The rules are the approval policy's, which a person who decides may not be able to read.
**Workaround:** the page offers to set checks aside at the three steps that approve a loan, as the platform does today, and explains a refusal.

## LG-10 (P3): an application doesn't say what was paid out on it

`GET /api/v1/loan-applications/{id}` names neither the loan it became nor how much of the approved amount is paid, and a payout that came back
is only on a loan that was called off. **Workaround:** the application's pages read its loans and the payouts of each.

## LG-11 (P3): nothing says beforehand who may not start new payments

`GET .../payout-outlook` names why a person may not pay a loan out (`payer_bar`), and there is no such read for `POST .../new-schedule`, which
has the same rule. **Workaround:** the page offers the button, and its question says why when the platform refuses.

## LG-12 (P2): a late loan can't be paid off with another loan

`POST /loan-applications` takes a top-up or a refinance of a late loan, and its checks then refuse the member as in default because of that very
loan. **Workaround:** both are left out for a late loan, and the page says why.

## LG-13 (P3): how much can be waived, and by whom, is known only from a refusal

A loan says what is owed of its fees as one amount, and insurance, which can't be waived, is part of it. Nothing tells a person their own
`LOAN_WAIVE` limit either. **Workaround:** the form says that insurance can't be waived, the approval says that it goes up to one's own limit, and
both explain the platform's refusal (`lending.waiver_exceeds_waivable`, `lending.waiver_authority_limit`).

## LG-14 (P3): a loan offset is known by the loan's id alone

The requests to pay a loan from deposits or shares (`/deposits/{family}-offsets`, `/share-offsets`) name the loan by its id, not its number, can't
be filtered by loan, and a loan doesn't say that one waits. **Workaround:** the lists read each loan, one a row; a reader who can't open the loan
sees the start of its id; and a second request for the same account is explained when the platform refuses it.
