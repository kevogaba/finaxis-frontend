# Platform drift review: `643be2c` to `d157449`

**Status:** accepted by the owner on 24 December 2026, with every recommended option.

What the platform gained since the accounting completion, what it breaks or leaves stale in screens
already shipped, and the proposed order of work.

## Pinned commits

| Repository | Commit                                     | Pull request                                    |
| ---------- | ------------------------------------------ | ----------------------------------------------- |
| Platform   | `d157449924972b38dfdc7352c93f95ab079db2db` | #742, CI dependency cache                       |
| Frontend   | `77f8fac15d9978948f75dfb4407724ac2d96f4a1` | feat(shell): ask before leaving unsaved changes |

The previous platform pin was `643be2c`. There are 21 platform commits between the two. Later platform
merges are out of scope and get their own review.

**Method.** Every route mapping, request and response type, migration, permission and problem code that
changed between the pins was compared with this repository's calls, schemas, permission map and labels.
This was source reading only: nothing was run.

## Coverage

| Area                                        |  Routes | Used today |
| ------------------------------------------- | ------: | ---------: |
| At the old pin                              |     260 |        248 |
| New: chart templates (8 tenant, 4 platform) |      12 |          0 |
| New: surplus appropriation                  |       9 |          0 |
| New: by-laws                                |       6 |          0 |
| New: member register                        |       4 |          0 |
| New: failed background jobs                 |       3 |          0 |
| New: cash flow and changes in equity        |       2 |          0 |
| **At the new pin**                          | **296** |    **248** |

No route was removed. "Used today" at the old pin comes from the accounting gap review and its index,
not from a new count. The 12 unused there stay out for the reasons given there: four reconciliation
routes and eight that need no page.

## Drift in shipped screens

| #   | Area                 | What is wrong                                                                                                                               | Effect                                                                                                                   | Size  |
| --- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----- |
| D1  | Staff number         | `member_number` became `staff_number` (#722). The old name is sent for **one release** only, and `user-contract.ts` requires it             | **When the platform drops the old name, every user record page fails to load.** "Member no." also now means SACCO member | Must  |
| D2  | Reopening a year     | No message for `fiscal_year_appropriated`                                                                                                   | Generic error; the user isn't told to reverse the appropriation first                                                    | Must  |
| D3  | Journal reversal     | `APPROPRIATION` is unknown: no label, and Reverse is offered although the platform always refuses it                                        | Shown as `Unknown (APPROPRIATION)`, with a dead-end action                                                               | Must  |
| D4  | Account designation  | `STATUTORY_RESERVE` is missing from the form. It can be set only on a draft                                                                 | An institution can't set up the account an appropriation needs                                                           | Must  |
| D5  | Account pickers      | Retained earnings is still offered on manual journals, and it and the statutory reserve on posting-rule legs. The platform now refuses both | The user completes a journal or rule, then gets a generic refusal                                                        | Must  |
| D6  | Account deactivation | No message for `statutory_reserve_account_in_use`                                                                                           | Generic error                                                                                                            | Must  |
| D7  | Permissions          | 13 new codes; the fake API has 121 and the platform 134. Nine mutations have no view pair in `auth/permission-views.ts`                     | A screen gated on them would offer actions the platform refuses                                                          | Must  |
| D8  | Invitation status    | A failed attempt that will be retried now stays `IN_PROGRESS` and carries its last error; the page shows the reason only when `FAILED`      | Someone watching a stuck invitation can't see why it is stuck                                                            | Small |
| D9  | Classification       | An equity account can no longer sit on a cash line, but the form still offers it                                                            | Refused with a message that blames the account's class                                                                   | Small |
| D10 | Settings             | Three new member-number settings appear, read-only, in a new "Members" group                                                                | They can't be changed in the app (slice 6)                                                                               | Small |
| D11 | Platform outages     | `503 service_unavailable` with `Retry-After` is new                                                                                         | The generic message is acceptable; a clearer one is cheap                                                                | Small |
| D12 | Audit log            | No label for `user.keycloak_invitation_email`                                                                                               | Shown by the fallback label                                                                                              | Small |
| D13 | Gap log              | AG-24 (comparative periods) and AG-57 (no reporting lines) are resolved by the platform                                                     | The log is out of date                                                                                                   | Small |

New permission pairs for D7:

| Mutation                                         | Views it needs                          |
| ------------------------------------------------ | --------------------------------------- |
| `chart_template.adopt`, `chart_template.approve` | `gl_account.view`                       |
| `appropriation.prepare`                          | `appropriation.view`, `gl_account.view` |
| `appropriation.approve`                          | `appropriation.view`, `journal.view`    |
| `member.capture`, `member.approve`               | `member.view`                           |
| `bylaw.propose`, `bylaw.approve`                 | `bylaw.view`                            |
| `background_job.rerun`                           | `background_job.view`                   |

## Changes that need no frontend work

Outbox dispatch without RabbitMQ (#740, #743's queueing), job retries (#730, #716), permission cache
eviction (#717), raw request bodies (#726, no route uses them), document storage (#732, no route yet),
CI (#742) and the documentation commits (#712, #721, #744, #755).

## Constraints that shape the plan

1. **A chart can be adopted once, and only into an empty chart.** Existing institutions with accounts
   can't use it. The fiscal calendar should exist first: approved accounts with no fiscal year block the
   business date from advancing.
2. **The seeded charts are provisional.** The Kenyan codes are placeholders, the Swahili labels are
   unreviewed, and a later correction doesn't reach an institution that has already adopted
   (platform #735). The page has to say so before anyone confirms.
3. **Every appropriation is refused in production for now.** No pack version holds the statutory minimum
   (`regulatory.parameter_missing`, platform #733). The screens can be built and tested, but not used until
   two platform people publish the value.
4. **The two new statements need a classified chart.** They refuse with up to 50 account codes until every
   account is classified. An adopted chart already is; an older one needs the Unclassified page first.
5. **Members stop at draft.** At this pin a member can be captured, amended and read. Submission, approval,
   withdrawal and deletion don't exist, and only the person who captured a draft may amend it.
6. **The member API is still moving.** By their titles, open platform pull requests #753, #754, #758, #759
   and #761 add search, identifiers and identity verification.

## Proposed slices

| #   | Slice                        | Routes | Depends on | Delivers                                                                                                                                         |
| --- | ---------------------------- | -----: | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Catch-up of shipped screens  |      0 | none       | D1 to D9 and D11 to D13, test first; fake API at 134 codes; the contract refreshed to the new pin                                                |
| 2   | Chart templates              |     12 | 1          | 2a: preview, request, approve, reject and withdraw an adoption, and its place in Approvals. 2b: platform pages for templates and reporting lines |
| 3   | Statements and comparatives  |      2 | 1          | Cash flow and changes in equity, a prior-year option on all four statements, and an unclassified refusal that links to the page that fixes it    |
| 4   | Surplus appropriation        |      9 | 1          | Draft, submit, approve, reject, cancel and reverse, its place in Approvals, and a plain explanation when the pack has no minimum                 |
| 5   | Failed background jobs       |      3 | 1          | A platform list of jobs whose retries have ended, rerun one, and rerun all of a kind, each with a reason                                         |
| 6   | By-laws and member numbering |      6 | 1          | Propose, approve, reject and withdraw a version; the three member-number settings become editable (D10)                                          |
| 7   | Member register              |      4 | 1, 6       | **Proposed: deferred** to the next pin (constraints 5 and 6)                                                                                     |

Slices 1 to 6 use 32 of the 36 new routes. Slices 2 to 6 don't depend on each other, so their order can
change. Each gets its own plan just before it starts, after its contract capture. The rules in the
[accounting completion index](../plans/2026-12-23-accounting-completion-00-index.md) carry over, with the
new pin: contract first, one pull request per plan, stacked, and `pnpm check` and `pnpm test:e2e` clean.

## Approaches considered

| Approach                                        | Trade-off                                                                                                            |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Drift first, then feature slices** (proposed) | Fixes what users can hit now, and each pull request stays reviewable. The features arrive over several pull requests |
| Drift only                                      | Smallest, but the new platform features stay unreachable                                                             |
| Follow platform merge order                     | Easy to track, but puts new pages ahead of the user-record failure and the dead ends                                 |

## Assumptions

1. `kevogaba/finaxis-frontend` is the frontend meant, not the attached `fineract-frontend`, which holds
   only a design handoff from May 2026.
2. The platform isn't changed by this work. Missing fields go to the gap logs, from AG-59.
3. `staff_number` is served wherever this frontend will be deployed, so D1 can switch over outright. If an
   older platform must also work, D1 has to accept both names.
4. The dates and counts here are true at the two pins only.

## Decisions

| #   | Decision                                                                                         | By    | Cost if wrong                                               |
| --- | ------------------------------------------------------------------------------------------------ | ----- | ----------------------------------------------------------- |
| 1   | Slices 1 to 6 are in; the member register waits for the next pin                                 | Owner | Members stay API-only until then                            |
| 2   | Surplus appropriation is built now, before a pack holds the statutory minimum                    | Owner | Its screens can't be used in production until platform #733 |
| 3   | The frontend and platform deploy together, so it reads `staff_number` only                       | Owner | User records fail against a platform older than #722        |
| 4   | Work is pushed to `kevogaba/finaxis-frontend`, starting with this review as a draft pull request | Owner |                                                             |
