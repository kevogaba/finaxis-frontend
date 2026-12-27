# Accounting catch-up 1: switches, the dividend line, account roles and two refusals

**Goal:** Accounting and the approval settings follow the platform as it is at `b3ff124`.

**Owner decision (2026-12-26):** go with the recommendations of the accounting comparison, as four stacked pull
requests: this one, one list of approvals with a filter by kind, chart search and account names on lines, and who
prepared, submitted, approved and posted.

## What changes

1. **Second-person checks that a request turns off.** User invites, branch creation and period close are now guarded
   switches (platform ADR 0066): `PUT` answers 409 when it would turn one off. Settings asks for a request instead, as
   it does for the members' checks. Period close stays off until it is turned on. Only the share reversal's switch is
   still an ordinary setting.
2. **The dividend of a surplus appropriation.** A line of kind `DIVIDEND`, at most one: an equity account and the most
   the members' dividend may take. The form used to read every other line as a transfer, so saving a draft that had
   one would have turned it into a transfer.
3. **The form in two steps,** because it now has more than eight fields: Year, then Transfers. Each part of a draft is
   then edited on a small form of its own (`edit/year`, `edit/lines`). The dividend sits with the reserves: the platform
   judges every account at each save, so two forms could leave a draft that neither can save.
4. **Two account roles** in a mapping set: `DIVIDEND_RESERVE` and `MEMBER_PAYABLE`.
5. **Two refusals:** `module_journal_not_reversible` (only shares reverses a journal of shares; its Reverse button is
   left out) and `appropriation_has_dividend`.

## Not here

Declaring, approving and paying a dividend belongs to the shares module. New gap: AG-64.
