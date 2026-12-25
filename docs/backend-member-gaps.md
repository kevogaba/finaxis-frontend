# Backend member gaps

What the Members workspace needs and the platform's member API does not give, found while designing the
module on 2026-12-24. The frontend does **not** change the backend: each gap is handled in the UI and
listed here so that it can be raised in the platform repository.

- **Evidence:** `kevogaba/finaxis-platform` `main`, first at `647a9e9` and checked again at `8161a2e` (pull requests 775, 776,
  781, 782 and 784 merged), by reading every member, employer, signatory, document, consent and message template route,
  ADR 0062, and the open issues of the member epic (530). No live probes.
- Entries are `MG-n`, **Open** until the platform closes them. Priorities: P1 blocks an honest screen,
  P2 has a workaround, P3 is a convenience. Re-verify before each chunk.
- **No issue has been opened for any of these.** The owner decides which are.
- The backend team's version, with a "done when" list per gap: <https://claude.ai/artifact/9u3B4iyRcGctuyeTWtTThz>.
- Companion: [`superpowers/specs/2026-12-24-members-module-design.md`](superpowers/specs/2026-12-24-members-module-design.md).

## What `main` serves today

At `8161a2e`: MG-6, MG-7, MG-11 and MG-12 are **closed**, MG-10 is closed for employers, and MG-13 to MG-20 are new.

| Area                                    | Gaps still open                     |
| --------------------------------------- | ----------------------------------- |
| Register and applications               | MG-1, MG-2, MG-3, MG-4, MG-5, MG-10 |
| Identity numbers and related parties    | MG-8, MG-18, MG-19                  |
| Employers and employments               | MG-8, MG-17                         |
| Joint, group and corporate members      | MG-1, MG-5, MG-8                    |
| Consent, data-subject requests, erasure | MG-13, MG-14, MG-15, MG-16          |
| Documents                               | MG-1, MG-20                         |
| By-laws, identity checks                | None of their own                   |
| Message templates                       | MG-9                                |

**No route moves a member out of `DRAFT`.** Submission, return, rejection, approval and admission are issue 543. Until then
identity checks, admitted members' screens and everything after them have no member to act on.

## MG-1. An officer cannot see what an application still needs (P1, Open)

**Gap.** What must be present depends on the institution's regulatory pack (identity numbers, documents,
tax number, languages) and its by-laws (member types). Those are readable only under
`regulatory_policy.view` and `bylaw.view`, which only administrators hold by default. An officer with
`member.capture` would learn what is missing only when a submission is refused.

**Frontend handling.** The section list says "Added" or "Not started" and claims no requirement beyond
the platform's fixed rules. A language that is not supported is refused on save and named. The by-laws'
member types are checked when any member is captured, an individual included, and the refusal is named.
**Ask.** Two reads under `member.capture`: the choices for a new application (allowed member types and
supported languages), and a draft's readiness (each unmet requirement as a code, from the same check
submission runs). Best built with issue 543, which writes that check.

## MG-2. A member does not say who captured it (P2, Open)

**Gap.** Only the author may edit a draft, but `GET /members/{id}` has no author.

**Frontend handling.** `GET /members/{id}/identifiers` answers `masked: false` to exactly a draft's
author, so that is used, at the cost of a second read. **Ask.** `created_by` on the member, as other
maker-checker records have; later also who submitted and who decided.

## MG-3. A draft cannot be withdrawn (P1, Open)

**Gap.** ADR 0062's lifecycle has `DRAFT` to `WITHDRAWN` and `APPROVED` to `WITHDRAWN`, but there is no
route, and issue 543's scope names submit, return, reject, approve and admit, not withdraw. A mistaken or
abandoned draft, with its personal data, stays for good. Only its author may change it, so one whose author has left is stranded too.

**Frontend handling.** No action is shown. **Ask.** Add both withdrawals to issue 543.

## MG-4. No history of a member (P2, Open)

**Gap.** Every transition is logged, but nothing serves the log.

**Frontend handling.** No Activity tab. **Ask.** A paginated read of a member's transitions under
`member.view`: from, to, when, by whom and the reason.

## MG-5. The member list has two filters (P3, Open)

**Gap.** `GET /members` takes one status and one branch. An officer cannot list their own drafts or one
member type, and a row has no date, so a queue cannot show what has waited longest. The search has no member type filter, so choosing a signatory, who must be an individual, also returns groups and companies.

**Frontend handling.** One tab per status, ordered by name. **Ask.** `member_type` and
`captured_by_me` filters, and the captured and submitted dates on the row, with oldest first for the
queues.

## MG-6. An employer proposal cannot be withdrawn (P2, Closed by platform 775)

**Resolution.** `POST /tenant/employers/{id}/withdraw`, for the proposer alone. A withdrawn registration is `WITHDRAWN` and frees its
code; a withdrawn change leaves the employer as it was.

## MG-7. Employers cannot be searched by name (P3, Closed by platform 775)

**Resolution.** `GET /tenant/employers?q=` finds part of a name or of a code.

## MG-8. A refusal about one entry of a set does not say which (P3, Open)

**Gap.** Identity numbers and related parties are saved as whole sets (up to 6 and 20). A refusal such as
`member.guardian_required` or `member.identifier_invalid` carries a code and a sentence, never the entry,
because it must not repeat a name or a value. Employments and signatories are refused the same way.

**Frontend handling.** The form checks the same rules first and marks the field; a refusal that still
comes back is shown for the whole form. **Ask.** The entry's position in the request, or the identifier's
type, as a structured property. Neither is personal data.

## MG-9. Message templates publish no placeholders and take no version (P2, Open)

**Gap.** Each message accepts a closed set of `{placeholder}` names, and one requires `{code}`, but no
route returns them and a wrong one is a 422. The save takes no `row_version`, though the read returns one,
so the second of two people editing silently replaces the first's text.

**Frontend handling.** A copy of the catalogue pinned by a test, and a re-read before the save that
refuses a changed template (a small window remains). **Ask.** The placeholders on the read, and an
optional `row_version` on the save.

## MG-10. Member rows carry only the branch's id (P3, Open for the branch)

**Gap.** The list, search and record return `home_branch_id`. A reader with `member.view` but not
`branch.view` cannot look its name up.

**Frontend handling.** The profile's own branches are used first, then a short id. **Ask.** The home branch's code and name beside its id. An employment
carries its employer's since 775.

## MG-11. Changes to an employer wait unseen (P2, Closed by platform 775)

**Resolution.** `GET /tenant/employers?pending=true` lists all four kinds of proposal, whatever the employer's status.

## MG-12. A person's record does not show whom they sign for (P3, Closed by platform 776)

**Resolution.** `GET /members/{id}/mandates`, paginated, with the role. Members of branches the reader cannot view are neither
listed nor counted.

## MG-13. An erased member is not marked (P1, Open)

**Gap.** An erasure (`POST /data-subject-requests/{id}/approve-erasure`) keeps the member's status, and neither the record nor the
list says that it happened. An erased draft stays under Drafts as "[erased]" for good, its author's identifiers still read
`masked: false`, and every save is refused with `member.erased`.

**Frontend handling.** A display name of exactly `[erased]` is read as erased and no change is offered. **Ask.** `erased_at` on
the record and the row, and erased members left out of the list by default.

## MG-14. A data-subject request does not say whose it is (P1 for a data protection officer, Open)

**Gap.** Requests and expired records carry `member_id` alone, and `data_subject_request.manage` and `.approve` need
`data_subject_request.view`, not `member.view`. A role made of those codes can neither find a member to open a request for nor name
the one a request is about. The list has no member filter either.

**Frontend handling.** Names are looked up where the reader holds `member.view`, and a request is opened from the member's record.
**Ask.** The member's number and name on each row, a `member_id` filter, and `member.view` paired with `.manage`.

## MG-15. Whether a request needs a due date is learnt from a refusal (P2, Open)

**Gap.** `due_on` is required when the regulatory pack states no response period and refused when it states another date. No read says which.

**Frontend handling.** The date is an optional field, and a refusal says at it whether one is needed. **Ask.** The response period, or null, under
`data_subject_request.manage`.

## MG-16. Nothing lists the consent wordings (P2, Open)

**Gap.** Recording a consent needs a `wording_version`, and no route or setting holds the versions or their text, so an officer types a
code from paper into an entry that can never be corrected. `current` also holds one entry per purpose **and** channel, so a later refusal
for every channel can stand beside an older grant for one.

**Frontend handling.** The code is typed, and the later of the two entries is shown as the one in force. **Ask.** The current
wording per purpose, as a list or a setting.

## MG-17. An officer who captures may be unable to choose an employer (P2, Open)

**Gap.** An employment names an `employer_id`, and only the employer list gives one. It needs `employer.view`, which nothing pairs
with `member.capture`.

**Frontend handling.** Adding an employment is left out without `employer.view`, and the page says why. **Ask.** Let `member.capture`
list active employers (id, code and name).

## MG-18. An officer may be unable to read the institution's country (P2, Open)

**Gap.** The platform reads a phone number without a `+` in the organisation's country. Only `GET /api/v1/tenant` gives that
country, under `tenant.view`, which nothing pairs with `member.capture`. `/auth/me` does not carry it.

**Frontend handling.** The phone field starts on the institution's country when it can be read. Otherwise the person chooses the
country code, and nothing is guessed. **Ask.** Add the organisation's `country_code` to `/auth/me`.

## MG-19. A related party's phone number is not checked or normalised (P2, Open)

**Gap.** A next of kin's, nominee's or guardian's contact is one free text (a phone number, an email address or a postal address), stored
as sent. A member's own phone number is checked and stored as E.164; these are not.

**Frontend handling.** Text that looks like a phone number must be a valid one and is sent as E.164. **Ask.** Do the same on the platform, or
split the contact by type.

## MG-20. A document says too little about itself (P2, Open)

**Gap.** Three things about `GET /members/{id}/documents`. A withheld `payment_reference` is `null`, as one never recorded is. The answer
has no kind of file, size or uploader, so a page can't offer a preview or say what it will download. And the officer who added an
identity document can't open it to check it without `member_document.view`.

**Frontend handling.** A proof of payment reads "Not shown to you" for a reader without the code. Documents are downloaded, never
previewed. The author sees no download they may not make. **Ask.** A flag for what is withheld, the content type and size, and the
author's own files while the application is a draft.

## Not built yet: what the open issues do not mention

These are not gaps: the routes do not exist. Each chunk that waits for one checks this list first.

| Platform issue                  | What the screens need                                                             |
| ------------------------------- | --------------------------------------------------------------------------------- |
| 543, review and admission       | Withdrawal of a draft (MG-3); what a submission still needs (MG-1)                |
| 544, entrance fee               | The fee in force, readable by whoever admits, and the journal it posted           |
| 545, changes to a member        | The waiting change with its old and new values, masked; withdrawal by its author  |
| 546, KYC refresh                | The next due date (`kyc_due_on` is always null today); a list of reviews due      |
| 547, dormancy, suspension, exit | An exit's notice end date; a list of suspensions and exits waiting for a decision |
| 548, guarantors                 | A member's acknowledgements with their expiry; resend and cancel                  |
| 549, import                     | Download of the dry-run report; withdrawal of a batch by its author               |
