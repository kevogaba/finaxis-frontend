# UI consistency: design

Approved by the owner on 2026-12-23 with every recommended answer. The rules live in
[UI patterns](../../ui-patterns.md), which is what to follow; this file records why, the choices, and
which action goes where.

## Why

Pages built at different times behaved differently. Headers held up to seven buttons, many of them
disabled; some decisions sat in a card lower down. Gaps between cards ranged from 0 to 20 px. Some
tabs redrew the whole page. Only Accounting had a loading state, and it replaced the header.

## Goals and non-goals

One header, one spacing, one tab behaviour and one loading state in Accounting, Administration,
Platform administration and Profile, kept that way by shared parts, lint rules and documentation.

Not in scope: new backend features and new permissions. The unsaved-changes warning came later, on its
own (`docs/ui-patterns.md`, "Unsaved changes"). Who may do what does not change; only what is shown
does.

## Approaches

1. **Shared parts that place the actions, plus lint rules (chosen).** Pages list their actions and
   the header decides the layout, so a page can't drift.
2. Fix each page by hand. Quicker at first, but nothing stops the next page from differing.
3. A configuration that describes every record page. More rigid than these pages need.

## Choices

| #   | Question                                | Choice                                                                                                                                     |
| --- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | What "no disabled buttons" covers       | Actions only. Pagination ends, a running request, form fields and editor limits stay                                                       |
| 2   | An action hidden for lack of permission | No note                                                                                                                                    |
| 3   | List pages                              | Same two-button limit. In the chart of accounts, Unclassified accounts and Balance watch become tabs                                       |
| 4   | Wording, dates and edit pages           | Included, last: "Pending approval", "7 Sep 2026", and edit pages without the record's buttons and tabs                                     |
| 5   | Delivery                                | At most three stacked pull requests (owner, 2026-12-23): shared parts, docs and Accounting; Administration; Platform, Profile and choice 4 |
| 6   | Pagination (owner, 2026-12-23)          | MUI's `TablePagination` everywhere, keyset lists included, with labelled arrows instead of text buttons that overflow on a phone           |

This replaces the earlier rule that a blocked action stays visible, disabled, with its reason
([parity design](2026-09-25-admin-prototype-parity-design.md) section 6.6).

## Where each action goes

_Italic_ means red and last. "Withdraw" is what the person who asked sees in place of the decision,
with a note that someone else must decide. The permission still decides whether any of them shows.

| Record and status                     | Filled              | Outlined           | Menu                                             |
| ------------------------------------- | ------------------- | ------------------ | ------------------------------------------------ |
| Fiscal year, not fully divided        | Add period          |                    |                                                  |
| Fiscal period, future                 | Open period         |                    | Reports                                          |
| Fiscal period, open                   | Close period        | Request close      | Reports                                          |
| Fiscal period, close requested        | Approve and close   | Reject             | Reports                                          |
| Fiscal period, closed                 |                     | Reopen period      | Reports, _Lock period_                           |
| GL account, draft                     | Submit for approval | Edit               | Add child account, _Cancel draft_                |
| GL account, pending                   | Approve             | Reject             |                                                  |
| GL account, active                    |                     | Edit               | Reporting lines, Add child account, _Deactivate_ |
| Manual journal, draft                 | Submit              | Edit               | _Cancel journal_                                 |
| Manual journal, pending               | Approve             | Reject             |                                                  |
| Posted journal                        |                     | _Reverse_          |                                                  |
| Opening balances, draft               | Submit              | Edit lines         | Import lines, Edit details, _Cancel draft_       |
| Opening balances, pending             | Approve and post    | Reject             |                                                  |
| Opening balances, posted              |                     | _Reverse batch_    |                                                  |
| Posting rule                          | New version         |                    |                                                  |
| Posting rule version, draft           | Submit              | Edit               | Preview, _Cancel draft_                          |
| Posting rule version, pending         | Approve             | Return to draft    | Preview                                          |
| Posting rule version, approved        |                     | Preview            | _Retire_                                         |
| Mapping set, draft                    | Submit              | Edit               | Copy to a new set, _Cancel draft_                |
| Mapping set, pending                  | Approve             | Return to draft    | Copy to a new set                                |
| Mapping set, approved                 |                     | Copy to a new set  | _Retire_                                         |
| Rate, tolerance or threshold, pending | Approve             | Reject             |                                                  |
| Tolerance, approved                   |                     | _Retire_           |                                                  |
| Branch, draft                         | Submit              | Edit               | _Discard draft_                                  |
| Branch, pending                       | Activate            | Return             | Edit                                             |
| Branch, active                        |                     | Edit               | _Suspend, Close branch_                          |
| Branch, suspended                     | Reactivate          | Edit               | _Close branch_                                   |
| Role, active                          |                     | Edit               | _Deactivate, Archive_                            |
| Role, disabled                        | Activate            | Edit               | _Archive_                                        |
| Member, pending                       | Approve             | Reject and revoke  | Retry provisioning, Resend invitation            |
| Member, active                        |                     | Edit membership    | _Suspend, Revoke_                                |
| Member, suspended                     | Reactivate          | Edit membership    | _Revoke_                                         |
| Authority limit or closure, pending   | Approve             | Reject             |                                                  |
| Closure, approved                     |                     | _Cancel closure_   |                                                  |
| Institution, draft                    | Submit              | Amend draft        |                                                  |
| Institution, pending                  | Approve             | Return for changes | _Reject_                                         |
| Institution, active                   |                     |                    | _Suspend, Deprovision_                           |
| Institution, suspended                | Reactivate          |                    | _Deprovision_                                    |
| Pack version, draft                   | Submit              | Edit               | _Withdraw_                                       |
| Pack version, pending                 | Approve             | Return to author   | _Reject_                                         |
| Pack binding, pending                 | Approve             | Reject             |                                                  |
| Platform account, active              |                     |                    | _Suspend, Deactivate_                            |
| Platform account, suspended           | Reactivate          |                    | _Deactivate_                                     |

For a status not listed: the act that moves the record forward is filled, Edit or the counterpart is
outlined, and the rest go in the menu.

## Assumptions

- The two-button limit is for page headers. A form keeps its Save and Cancel, a dialog its two
  buttons, and a table row its own small actions.
- An act that ends a record on its own (Reverse on a posted journal) is an outlined red button, since
  a menu of one hides it for no gain.
- Two red actions and nothing else (an active institution) stay in the menu, so neither is one
  click away.
