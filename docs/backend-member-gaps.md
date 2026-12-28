# Backend member gaps

What the Members workspace needs and the platform's member API does not give, found while designing the
module on 2026-12-24. The frontend does **not** change the backend: each gap is handled in the UI and
listed here so that it can be raised in the platform repository.

- **Evidence:** `kevogaba/finaxis-platform` `main`, first at `647a9e9`, checked again at `8161a2e` and at `a3dd670` with the
  open pull request 808 (`53216b8`), and at `69e98b8`, by reading every member, employer, signatory, document, consent and message template route,
  ADR 0062, and the open issues of the member epic (530). No live probes.
- Entries are `MG-n`, **Open** until the platform closes them. Priorities: P1 blocks an honest screen,
  P2 has a workaround, P3 is a convenience. Re-verify before each chunk.
- **No issue has been opened for any of these.** The owner decides which are.
- The backend team's version, with a "done when" list per gap: <https://claude.ai/artifact/9u3B4iyRcGctuyeTWtTThz>.
- Companion: [`superpowers/specs/2026-12-24-members-module-design.md`](superpowers/specs/2026-12-24-members-module-design.md).

## What `main` serves today

At `a3dd670`: MG-1 to MG-12 are **closed**, MG-13 to MG-20 are still open, and MG-21 to MG-23 are new. Pull request 808 closes none.
At `69e98b8`: none of those is closed, and MG-24 to MG-27 are new.
At `b3ff124`: MG-26 and MG-27 are answered by an open platform pull request, and the others are being closed there too.

| Area                                    | Gaps still open            |
| --------------------------------------- | -------------------------- |
| Identity numbers and related parties    | MG-18, MG-19               |
| Employments                             | MG-17                      |
| Changes to an admitted member           | MG-21, MG-22, MG-23        |
| Applications and history                | MG-22                      |
| Consent, data-subject requests, erasure | MG-13, MG-14, MG-15, MG-16 |
| Documents                               | MG-20                      |
| Imported members                        | MG-24                      |
| Suspension, exits, second-person rules  | MG-22, MG-25 to MG-27      |

Until an institution's regulatory pack holds the KYC keys (`docs/operations/publish-member-kyc-keys.md` in the platform, 2027-01-02
at the earliest), no application can be submitted: readiness answers `blocked_by`, and a submission `regulatory.parameter_missing`.

## MG-1. An officer cannot see what an application still needs (P1, Closed at `a3dd670`)

**Resolution.** `GET /members/capture-options` answers the member types and languages under `member.capture`, and
`GET /members/{id}/readiness` lists each unmet requirement of a draft with its section, from the check a submission runs. What the
institution's setup lacks is under `blocked_by`. Which identity documents count is the pack's, never the screen's to assume.

## MG-2. A member does not say who captured it (P2, Closed at `a3dd670`)

**Resolution.** `created_by`, `submitted_by`, `submitted_at` and `decided_by` on the member. A draft's author is now read from `created_by`, not
from whether its identifiers are masked. They are ids alone (MG-22).

## MG-3. A draft cannot be withdrawn (P1, Closed at `a3dd670`)

**Resolution.** `POST /members/{id}/withdraw` with a reason, for a draft or an approved application: by its author with
`member.capture`, or by anybody else with `member.approve`. It ends the application and erases nothing.

## MG-4. No history of a member (P2, Closed at `a3dd670`)

**Resolution.** `GET /members/{id}/transitions`, paginated, newest first, with the reason of each. For a move made before `V90` only the
newest reason was kept.

## MG-5. The member list has two filters (P3, Closed at `a3dd670`)

**Resolution.** `member_type` and `captured_by_me` on the list, `member_type` on the search, `created_at` and `submitted_at` on a row, and the
submitted, reviewed and approved applications oldest submission first.

## MG-6. An employer proposal cannot be withdrawn (P2, Closed by platform 775)

**Resolution.** `POST /tenant/employers/{id}/withdraw`, for the proposer alone. A withdrawn registration is `WITHDRAWN` and frees its
code; a withdrawn change leaves the employer as it was.

## MG-7. Employers cannot be searched by name (P3, Closed by platform 775)

**Resolution.** `GET /tenant/employers?q=` finds part of a name or of a code.

## MG-8. A refusal about one entry of a set does not say which (P3, Closed at `a3dd670`)

**Resolution.** A refusal about one entry carries `violations[0].field`: `identifiers[i]`, `related_parties[i]`, `employments[i]` or
`signatories[i]`, the place in the request. A rule about the whole set names none.

## MG-9. Message templates publish no placeholders and take no version (P2, Closed at `a3dd670`)

**Resolution.** The read answers `placeholders` and `required_placeholders`, and the save takes `row_version` and refuses a stale one with 409
`notification.template_stale`. The version is optional: a save without it still replaces whatever is stored, so the screen always sends it
once a wording exists.

## MG-10. Member rows carry only the branch's id (P3, Closed at `a3dd670`)

**Resolution.** `home_branch_code` and `home_branch_name` on the row, the search and the record.

## MG-11. Changes to an employer wait unseen (P2, Closed by platform 775)

**Resolution.** `GET /tenant/employers?pending=true` lists all four kinds of proposal, whatever the employer's status.

## MG-12. A person's record does not show whom they sign for (P3, Closed by platform 776)

**Resolution.** `GET /members/{id}/mandates`, paginated, with the role. Members of branches the reader cannot view are neither
listed nor counted.

## MG-13. An erased member is not marked (P1, Answered)

**Gap.** An erasure (`POST /data-subject-requests/{id}/approve-erasure`) keeps the member's status, and neither the record nor the
list says that it happened. An erased draft stays under Drafts as "[erased]" for good, its author's identifiers still read
`masked: false`, and every save is refused with `member.erased`.

**Frontend handling.** No change is offered to an erased record, and its page says that the details were erased.

**Resolution.** `erased_at` on the record and the row, and the list leaves erased members out unless `include_erased=true`, in the platform's member facts pull request.

## MG-14. A data-subject request does not say whose it is (P1 for a data protection officer, Answered)

**Gap.** Requests and expired records carry `member_id` alone, and `data_subject_request.manage` and `.approve` need
`data_subject_request.view`, not `member.view`. A role made of those codes can neither find a member to open a request for nor name
the one a request is about. The list has no member filter either.

**Frontend handling.** The list and the request name the member. The name leads to the record for who may open it.

**Resolution.** `member_number` and `display_name` on each request and expired record, and a `member_id` filter, in the platform's member reads pull request. **Still open:** `member.view` is not paired with `data_subject_request.manage`. Pairing them narrows roles that hold the one alone or widens what they see, so the owner decides.

## MG-15. Whether a request needs a due date is learnt from a refusal (P2, Answered)

**Gap.** `due_on` is required when the regulatory pack states no response period and refused when it states another date. No read says which.

**Frontend handling.** The form leaves the date out and says how many days there are, or requires it where the regulations give none.

**Resolution.** `GET /data-subject-requests/response-period` answers `response_days`, or `null`, in the platform's member reads pull request.

## MG-16. Nothing lists the consent wordings (P2, Answered)

**Gap.** Recording a consent needs a `wording_version`, and no route or setting holds the versions or their text, so an officer types a
code from paper into an entry that can never be corrected. `current` also holds one entry per purpose **and** channel, so a later refusal
for every channel can stand beside an older grant for one.

**Frontend handling.** The version in use is filled in once a purpose is chosen, and an officer can type the one on an older form. The three settings are on the Members tab.

**Resolution.** Three tenant settings (`member_consent_wording_processing`, `..._marketing`, `..._credit_bureau`), and `current_wordings` with a member's consents, in the platform's member reads pull request. `current` still holds one entry per purpose and channel, and the later one decides.

## MG-17. An officer who captures may be unable to choose an employer (P2, Answered)

**Gap.** An employment names an `employer_id`, and only the employer list gives one. It needs `employer.view`, which nothing pairs
with `member.capture`.

**Frontend handling.** Whoever captures members can add an employment.

**Resolution.** `GET /tenant/employers/capture-options` under `member.capture`, in the platform's member reads pull request.

## MG-18. An officer may be unable to read the institution's country (P2, Answered)

**Gap.** The platform reads a phone number without a `+` in the organisation's country. Only `GET /api/v1/tenant` gives that
country, under `tenant.view`, which nothing pairs with `member.capture`. `/auth/me` does not carry it.

**Frontend handling.** The phone field starts on the institution's country when it can be read. Otherwise the person chooses the
country code, and nothing is guessed. **Resolution.** `/auth/me` answers the organisation's `country_code`, in the platform's member reads
pull request, and the phone field starts on it for everybody.

## MG-19. A related party's phone number is not checked or normalised (P2, Open)

**Gap.** A next of kin's, nominee's or guardian's contact is one free text (a phone number, an email address or a postal address), stored
as sent. A member's own phone number is checked and stored as E.164; these are not.

**Frontend handling.** Text that looks like a phone number must be a valid one and is sent as E.164. **Ask.** Do the same on the platform, or
split the contact by type.

## MG-20. A document says too little about itself (P2, Answered)

**Gap.** Three things about `GET /members/{id}/documents`. A withheld `payment_reference` is `null`, as one never recorded is. The answer
has no kind of file, size or uploader, so a page can't offer a preview or say what it will download. And the officer who added an
identity document can't open it to check it without `member_document.view`.

**Frontend handling.** A document says what kind of file it is, its size and who added it. Files are still downloaded and never previewed.

**Resolution.** `payment_reference_withheld`, `content_type`, `size_bytes`, `uploaded_by` and `may_open`, in the platform's member changes pull request. An application's author may open its files while it is a draft.

## MG-21. A change to an admitted member replaces a set whose values are masked (P1, Open)

**Gap.** `POST /members/{id}/changes` replaces a whole section. After admission identity numbers, payroll numbers, contacts and
related parties' numbers are masked for everybody, so changing one entry means typing every other hidden value again. A slip becomes
a real change, and an entry left out is a removal.

**Frontend handling.** The change's page shows what it does entry by entry, so a slip or a removal is seen before it is approved. The forms
that propose one ask for each hidden value again, and refuse one whose length or end differs from its mask, so a slip in the hidden part
alone still gets through. **Ask.** Let an entry name the row it keeps by id, without its value.

## MG-22. A member's people are ids alone (P2, Answered)

**Gap.** `created_by`, `submitted_by`, `decided_by`, a transition's `actor_id`, a change's `proposed_by` and a review's actors are
ids. Naming one needs `user.view`, which officers do not hold. The accounting routes answer `{ id, display_name }` without it.
Status requests, exits, imports and the requests to turn a switch off are the same.

**Decided** (owner, 2026-12-26): the platform should send the names.

**Resolution.** Every read of a record that names staff has `people` (`[{id, display_name}]`) beside the ids, in the platform's member facts
pull request. `apiGet` keeps those names for the request, and `resolveUserNames` uses them before it looks anybody up. Until it is served,
a name needs `user.view`, and the start of the id is shown without it.

## MG-23. A change does not say what it still needs (P2, Open)

**Gap.** A change that lacks a document, a tax number or an identity number is refused only when the second person approves it. A KYC review
(#546) is the same: what stops it is said one thing at a time, and only when somebody submits or approves it.

**Frontend handling.** The change's page works out which files are missing from the platform's rules, says so, and leaves Approve out. What the
regulations ask is still learned from the refusal. **Ask.** The unmet requirements on the change, and on an open
review, as readiness has them for an application.

## MG-24. A record does not say that an import brought the member in (P2, Answered)

**Gap.** An imported member's numbers are checked after they are a member, and whoever uploaded or approved the import may not do
it. The member's read says neither that they were imported nor by which batch, so a screen can't tell who approved it.

**Frontend handling.** The check of numbers is offered for the members an import brought in.

**Resolution.** `import_batch_id` on the record, in the platform's member facts pull request.

## MG-25. A record does not say that a status change or an exit waits (P3, Answered)

**Gap.** `pending_change_id` says that a change waits. A status request and an exit have no such field, so the record needs two more
reads on every page. **Frontend handling.** The record reads a status request or an exit only where one waits.

**Resolution.** `pending_status_request_id` and `open_exit_id` on the record, in the platform's member facts pull request.

## MG-26. A request does not say whether it needs a second person (P2, Answered)

**Gap.** Each decision has a switch of its own, which only a holder of `settings.view` can read. An officer without it can't be told
before they act whether they may decide on what they asked for.

**Resolution.** `GET /api/v1/tenant/maker-checker-switches` answers every switch to every active member, in the platform's member
decisions pull request. A page asks it only for who is on both sides. Until it is served, the action is offered and the refusal explains.

## MG-27. An exit does not say who added its evidence (P3, Answered)

**Gap.** Whoever recorded an exit, stated its resolution or added its evidence may not complete it. The exit names only who recorded it, so
the others learn it from the refusal.

**Resolution.** An open exit has `maker_ids`, all of them, in the same pull request. Complete is left out for each while the switch is
on. Until it is served, only who recorded the exit is known, and the refusal explains for the others.

## Built since: what the open issues did not mention

Platform 547, 548 and 549 answer what this list asked for: an exit's notice end date, the queues of status changes and exits, a
guarantor's acknowledgements with their expiry, resend and cancel, and an import's report and withdrawal.
