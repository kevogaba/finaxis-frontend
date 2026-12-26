# Members module: build plan

Spec: [`../specs/2026-12-24-members-module-design.md`](../specs/2026-12-24-members-module-design.md).
Gaps: [`../../backend-member-gaps.md`](../../backend-member-gaps.md). Contract, started by chunk 2 and
grown by each later one: `../specs/2026-12-24-members-api-contract.md`.

## Goal

Everything the platform offers for members has a screen, up to the end of its E2 epic (platform issue 530). The work ships as one stack of review-sized pull requests, each reviewed on its own.

## The stack

| #   | Chunk                                                                                                                                                               | Ready when                |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| 0   | Design, gaps, this plan and the plans of chunks 1 and 2                                                                                                             | now                       |
| 1   | [Platform catch-up](2026-12-24-members-01-catch-up.md): newer permissions, audit and change-history names                                                           | now                       |
| 2   | [Members workspace and Register](2026-12-24-members-02-workspace-register.md)                                                                                       | now                       |
| 3   | [A member's record](2026-12-24-members-03-record.md), read only: personal details, addresses, identity, related parties                                             | now                       |
| 4   | [Find a member](2026-12-24-members-04-find.md)                                                                                                                      | now                       |
| 5   | [Start an application](2026-12-24-members-05-start.md); Drafts; edit personal details and addresses                                                                 | now                       |
| 6   | [Edit identity and contacts](2026-12-24-members-06-identity.md)                                                                                                     | now                       |
| 7   | [Edit next of kin, nominees and beneficiaries](2026-12-24-members-07-related-parties.md)                                                                            | now                       |
| 8   | [Message templates](2026-12-24-members-08-message-templates.md) (Administration)                                                                                    | now                       |
| 8b  | [Second catch-up](2026-12-24-members-08b-catch-up.md): the platform's changes of the same day, and the gaps rechecked                                               | now                       |
| 8c  | [Phone numbers as E.164](2026-12-24-members-08c-phone-numbers.md), in every form of the app                                                                         | now                       |
| 9   | [Employers](2026-12-24-members-09-employers.md): register, change, close, reopen, decide                                                                            | now                       |
| 10  | [A member's employment](2026-12-24-members-10-employment.md)                                                                                                        | now                       |
| 11  | [Joint, group and corporate members](2026-12-24-members-11-member-kinds.md)                                                                                         | now                       |
| 12  | [Signatories and the signing rule](2026-12-24-members-12-signatories.md)                                                                                            | now                       |
| 13a | [Documents of an application](2026-12-24-members-13a-documents.md)                                                                                                  | now                       |
| G1  | [Third catch-up](2026-12-25-members-gaps-1-catch-up.md): authors, filters, branch names, permissions, audit names                                                   | now                       |
| G2  | [Message templates](2026-12-25-members-gaps-2-templates.md): the platform's placeholders and version (MG-9)                                                         | now                       |
| G3  | [Refused entries](2026-12-25-members-gaps-3-refused-entry.md): a refusal shown at the entry it names (MG-8)                                                         | now                       |
| G4  | [Readiness](2026-12-25-members-gaps-4-readiness.md): what an application still needs, and what a new one may be (MG-1)                                              | now                       |
| G5  | [Withdraw and history](2026-12-25-members-gaps-5-withdraw-history.md) of an application (MG-3, MG-4)                                                                | now                       |
| 13b | [Submit an application](2026-12-25-members-13b-submit.md), and a tab for each stage                                                                                 | now                       |
| 14  | [Check identity numbers](2026-12-25-members-14-verification.md), and complete the checks                                                                            | now                       |
| 15  | [Send back, reject, approve and admit](2026-12-25-members-15-decide.md)                                                                                             | now                       |
| 16  | [Entrance fee](2026-12-25-members-16-entrance-fee.md), and its mapping set                                                                                          | now                       |
| 17a | [Consent](2026-12-24-members-17a-consent.md)                                                                                                                        | now                       |
| 17b | [Data-subject requests](2026-12-24-members-17b-data-requests.md)                                                                                                    | now                       |
| 18a | [Changes to a member](2026-12-25-members-18a-changes.md): see them, and decide as a second person                                                                   | now                       |
| 18b | [Propose a change](2026-12-25-members-18b-propose.md) of branch, language, name, personal details, addresses, signatories and documents                             | now                       |
| 18c | [Propose a change of hidden values](2026-12-25-members-18c-propose-hidden.md): numbers, employment and related parties, whose hidden values are typed again (MG-21) | now                       |
| 19  | [KYC reviews and standing](2026-12-25-members-19-kyc-reviews.md)                                                                                                    | now                       |
| P   | The platform's default message templates (Platform administration)                                                                                                  | after 19                  |
| 20  | Dormancy, suspension and exit                                                                                                                                       | platform issue 547 merges |
| 21  | Guarantor acknowledgements                                                                                                                                          | platform issue 548 merges |
| 22  | Member import                                                                                                                                                       | platform issue 549 merges |

The platform's issues 531 to 546 are on its `main` (`a3dd670`), checked on 2026-12-25 with pull request 808, which names branches,
employers and signatories in a change and belongs to chunk 18. The owner's order: G1 to G5, which take up the gaps the platform closed, then
13b to P, then a fresh look at the platform. Chunks 20 to 22 stay blocked. Verification through NIDA or IPRS (platform issue 774) is a chunk of its own.

## How the stack works

- Each chunk is one branch, one commit and one draft pull request whose base is the branch below it:
  `claude/tender-fermi-7sq0ek`, then `claude/tender-fermi-7sq0ek-01-catch-up`,
  `claude/tender-fermi-7sq0ek-02-register`, and so on.
- `pnpm check` and `pnpm test:e2e` pass on every branch, on its own base. A UI chunk shows screenshots.
- Review runs from the bottom up. A review fix amends that chunk's commit and rebases the ones above it.
- A merged chunk leaves the bottom of the stack: the next one is rebased onto `main` and retargeted.
- Work continues on the next ready chunk while lower ones are in review. The first stretch runs through chunk 8,
  then stops so that the platform can be checked again (owner, 2026-12-24).
- Checked again at `8161a2e` the same day. The second stretch is 8b, 8c, 9, 10, 11, 12, 13a and 17, and then stops for platform issue 543
  (owner: build what is not blocked).

## How the platform's changes come in

- The platform repository is fetched again only when the owner says so. The chunk that uses a merged change
  then starts with its contract capture: routes, fields, refusals and permissions read from `main`.
- The same step re-checks the open gaps. A gap the platform closed drops its workaround in that chunk, and
  `docs/backend-member-gaps.md` records the resolution.
- No chunk is built against an open platform pull request.

## Every chunk contains

A plan in this folder, the contract entries it uses, fake API routes that mirror the platform's checks and
refusals, the pages, unit and browser tests (with axe and a 375 px check), and the README and AGENTS.md lines
it makes true. The next chunk's plan is written when the one below it is ready for review.
