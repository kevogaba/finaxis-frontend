# Members 16: the entrance fee, and its mapping set

**Goal:** who admits an applicant knows what is posted and what would stop it, and an administrator chooses the accounts it is posted with.

**Spec:** the contract's "Applications". Platform at `a3dd670`: `MemberAdmissionFeeQueryService.kt`,
`docs/operations/entrance-fee-posting.md`.

## Decisions

- The fee is one line of the record's Overview at every stage, with the journal once posted: a link for a reader who may open it, else its
  reference.
- An approved application whose fee the platform would refuse isn't offered Admit; the header's note says what to do, in most cases to
  choose the home branch. A fee that can't be read still offers it, because the platform judges it again.
- A payment reference used twice only warns, in the dialog and on the Overview, as the platform has it. It names nobody.
- What accounting refuses is only known at admission. The message says that nobody was admitted and who puts it right.
- The setting stores an id, so it is chosen by name among the approved mapping sets, by somebody who can read them
  (`account_mapping.view`). Anyone else sees a short id and no Edit. The choices are the posting rule dry run's own read, one page of 100.

## Tasks

- [x] `modules/members/admission`: contract, service, rules and the Overview's line; the header and the dialog.
- [x] The setting `member_fee_mapping_set_id`.
- [x] The fake API's `admission-fee`, and the posting in `admit`.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- At All branches, an approver is told to choose the branch and isn't offered Admit.
- An institution without a fee sees "None", and admits without a word about accounts.
