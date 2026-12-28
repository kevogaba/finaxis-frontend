# Members: API contract

What the platform answers on the member routes the frontend uses, read from its source at `647a9e9`
(`MemberController`, `MemberQueryService`, `MemberApiDtos.kt`; ADR 0062). Each chunk adds the routes it uses.
Where the platform falls short, `docs/backend-member-gaps.md` has the entry.

A member is a member of the society. A staff user's access to a tenant is a **membership**
(`membership.view`), and no member code gives or needs one.

## `GET /api/v1/members`

One page of members, by name (case ignored) and then id; a list of `SUBMITTED`, `UNDER_REVIEW` or `APPROVED` is oldest
submission first. Needs `member.view`, **target-aware**: a tenant-wide
grant reads every branch, and a branch grant reads its own ACTIVE branches, whichever branch is selected.

| Query            | Meaning                                                                             |
| ---------------- | ----------------------------------------------------------------------------------- |
| `branch_id`      | One home branch. A UUID.                                                            |
| `status`         | One status. **Left out, drafts and refused applications are listed as well.**       |
| `member_type`    | One type, as below.                                                                 |
| `captured_by_me` | `true` keeps the members the caller started; `false`, the default, filters nothing. |
| `page`           | From 0.                                                                             |
| `size`           | 1 to 100, 25 by default.                                                            |

There is no name filter: a name is personal data, so it travels in the body of `POST /members/search`. There
is no sorting.

Statuses: `DRAFT`, `SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `ACTIVE`, `DORMANT`, `SUSPENDED`, `EXITING`,
`EXITED`, `REJECTED`, `WITHDRAWN`. The Register offers `ACTIVE`, `DORMANT`, `SUSPENDED`, `EXITING` and `EXITED`,
always one at a time.

An item:

| Field                                  | Type            | Note                                            |
| -------------------------------------- | --------------- | ----------------------------------------------- |
| `id`                                   | UUID            |                                                 |
| `member_number`                        | string or null  | Issued at admission                             |
| `member_type`                          | string          | `INDIVIDUAL`, `JOINT`, `GROUP`, `CORPORATE`     |
| `status`                               | string          |                                                 |
| `home_branch_id`                       | UUID            |                                                 |
| `home_branch_code`, `home_branch_name` | string          | Today's, for a reader without `branch.view` too |
| `submitted_at`                         | instant or null | The latest submission                           |
| `created_at`                           | instant         | When the application was started                |
| `display_name`                         | string          |                                                 |
| `row_version`                          | integer         |                                                 |

| Refusal                 | When                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| 400 `invalid_parameter` | A `branch_id` that is not a UUID, an unknown `status` or `member_type`, a bad page or size |
| 403 `forbidden`         | `member.view` is held nowhere                                                              |
| 403 `forbidden`         | A branch-scoped reader names a branch it may not view, unknown ones included               |

A tenant-wide reader who names an unknown branch gets an empty page.

## `POST /api/v1/members/search`

A read sent as a `POST`, so that a name or an identity number is never in a URL. No `Idempotency-Key`: the platform
keeps no record of it. Needs `member.view`, target-aware as the list is. The body names **exactly one** criterion:

| Field           | Meaning                                                                               |
| --------------- | ------------------------------------------------------------------------------------- |
| `member_number` | The whole number, at most 100 characters                                              |
| `name`          | Any part of a name, case ignored: 3 to 200 characters after trimming                  |
| `identifier`    | `identifier_type` and the whole `value` (at most 254), written in any form it accepts |
| `member_type`   | Optional. Narrows the matches; not a criterion of its own                             |
| `page`, `size`  | 0 and 25 when left out; `size` at most 100                                            |

It answers a page of the list's items, in the list's order, of **every** status, drafts included. An identity number
is compared after the platform's own clean-up: spaces and hyphens dropped and letters capitalised in a document's
number, a phone number read in the institution's country unless it starts with `+`, an email address in lower case.

A search by `identifier` writes one audit row, `member.identifier_search`, with the type and the number of
matches and never the value. No other search writes anything. One person has 30 searches a minute.

| Refusal                         | When                                                                                    |
| ------------------------------- | --------------------------------------------------------------------------------------- |
| 400 `invalid_parameter`         | Not exactly one criterion, a name blank or under 3 characters, a bad page or size       |
| 400 `validation_failed`         | An over-long value, a blank `member_number` or identifier `value`, no `identifier_type` |
| 403 `forbidden`                 | `member.view` is held nowhere                                                           |
| 422 `member.identifier_invalid` | The value cannot be one of its type                                                     |
| 409 `data_keys.unavailable`     | A search by `identifier`, when the institution's index key cannot be opened             |
| 429 `rate_limit_exceeded`       | Too many searches                                                                       |

## `GET /api/v1/members/{member_id}`

One member in full: the list's fields, and `preferred_language`, `person` (`null` for a member who is not one
person), `addresses` (by type, at most one of each), `created_at` and `updated_at`. Needs `member.view`, target-aware.

- `person`: `first_name`, `middle_name`, `last_name`, `date_of_birth`, `place_of_birth`, `occupation`, `gender`
  (`FEMALE`, `MALE`, `OTHER`, `UNDISCLOSED`), `marital_status` (`SINGLE`, `MARRIED`, `DIVORCED`, `WIDOWED`,
  `SEPARATED`, `UNDISCLOSED`), `nationality` (a country code). Only the first and last names are always there.
- An address: `address_type` (`PHYSICAL`, `POSTAL`), `line1`, `line2`, `locality`, `region`, `postal_code`,
  `country_code`.

Since `a3dd670` it also answers, each `null` until it applies: `created_by` (the author, who alone may change a draft), `submitted_by`,
`submitted_at`, `decided_by` (who last returned, rejected or approved it since the submission), `status_reason` (of a returned draft, a
rejected or a withdrawn application), `pending_change_id` and `admitted_on` (`dd-MM-yyyy`). People are ids alone (MG-22).

## `POST /api/v1/members`

Starts an application: a `DRAFT` whose author is the caller. Needs `member.capture`, checked **twice** (BG-03): by the
route in the selected context, and by the service, with `member.view`, at the home branch. Takes an
`Idempotency-Key`. Answers 201 `{id, status, row_version}` and nothing else.

| Field                | Required        | Rule                                                                                                                            |
| -------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `member_type`        | yes             | `INDIVIDUAL`, `JOINT`, `GROUP` or `CORPORATE`, each only where the by-laws in force admit it                                    |
| `home_branch_id`     | yes             | An ACTIVE branch                                                                                                                |
| `preferred_language` | no              | Two lower-case letters; `en` when left out. Any other must be one the pack supports                                             |
| `person`             | an individual   | As it is read; `first_name` and `last_name` required, each text at most 100 characters                                          |
| `name`               | the other types | At most 200 characters, not blank                                                                                               |
| `addresses`          | no              | At most one of each type; `line1` (200) and `country_code` required, `line2` 200, `locality` and `region` 100, `postal_code` 20 |

An optional text that is blank is refused: leave it out. A date of birth may be today, never later.

Refusals, in the order the platform checks:

| Refusal                              | When                                                                                                                                                     |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 403 `forbidden`                      | The code or its view is missing, in the selected context or at the branch                                                                                |
| 400 `validation_failed`              | The body breaks a rule above; no field is named                                                                                                          |
| 409 `member.business_date_missing`   | Any type but an individual, and no business date to read the by-laws at                                                                                  |
| 409 `member.bylaw_version_missing`   | No by-laws in force; an individual is still accepted                                                                                                     |
| 409 `member.bylaw_parameter_missing` | The by-laws in force do not say which types they admit; an individual is refused too                                                                     |
| 422 `member.member_type_not_allowed` | The by-laws in force do not admit the type, individuals included                                                                                         |
| 422 `member.home_branch_not_active`  | The branch is not ACTIVE, or not the institution's                                                                                                       |
| 422 `member.duplicate_address_type`  | Two addresses of one type                                                                                                                                |
| 422 `member.details_not_for_type`    | `person` for another type, `name` for an individual, or the type's own one left out                                                                      |
| 422 `member.text_blank`              | A `name` of no-break or other invisible spaces only; ordinary ones are a 400                                                                             |
| 422 `member.display_name_too_long`   | The names joined pass 200 characters                                                                                                                     |
| 409 `member.business_date_missing`   | A language other than `en`, and no business date to read the pack at                                                                                     |
| 409 `regulatory.…`                   | A language other than `en`, and the pack cannot be read: `binding_missing`, `pack_version_missing`, `parameter_missing`, `pack_version_content_mismatch` |
| 422 `member.language_not_supported`  | The pack does not have the language                                                                                                                      |
| 409 `data_keys.unavailable`          | A date of birth cannot be protected                                                                                                                      |

## `PUT /api/v1/members/{member_id}`

Replaces a draft: the same body without `member_type`, and with `row_version`, the version it was read at. **What is
left out is cleared**, so each of the two forms sends back the half it does not show. A change of home branch needs
the code at both branches. The type is the stored one and never changes, so `person` or `name` follows it; the by-laws
are not asked again. Answers `{id, status, row_version}`.

Checked first, before the refusals above:

| Refusal                  | When                                                                           |
| ------------------------ | ------------------------------------------------------------------------------ |
| 403 `forbidden`          | `member.capture` or its view is held nowhere, or the draft is another branch's |
| 404 `resource_not_found` | A tenant-wide holder names an unknown member                                   |
| 403 `member.not_author`  | Somebody else started it                                                       |
| 409 `member.not_draft`   | It is no longer a draft                                                        |
| 409 `member.stale`       | It changed since it was read                                                   |

The read names the author in `created_by`.

## `GET /api/v1/members/{member_id}/identifiers`

`member_id`, `row_version`, `masked` and `identifiers`, by type: `id`, `identifier_type`, `value`,
`verification_status` (`UNVERIFIED`, `VERIFIED`, `FAILED`) and `expires_on`. At most one of each type:
`NATIONAL_ID`, `PASSPORT`, `TAX_ID`, `REGISTRATION_NUMBER`, `PHONE`, `EMAIL`. A phone number and an email address
are never verified.

Values are whole only for the author of a `DRAFT` (`masked: false`). Everyone else gets the last four characters
(never more than half), or an email address's first letter and domain.

## `PUT /api/v1/members/{member_id}/identifiers`

Replaces the whole set a draft holds: what is left out goes, and an unchanged identifier keeps its row. Needs
`member.capture` as the draft's `PUT` does, takes an `Idempotency-Key`, and answers `{id, status, row_version}`.

- `row_version`, the member's own, and `identifiers`, at most six: `identifier_type`, `value` (at most 254, not
  blank) and `expires_on` (`dd-MM-yyyy`, or left out).
- National ID, passport and tax numbers are kept without spaces and hyphens, in capitals: 4 to 30 letters and digits. A phone
  number is kept with its country code; without a `+` it is read as one of the institution's country, and only its
  length is checked. An email address is kept in lower case.
- Another member's equal number is **not** reported here, so that nobody can find out who is registered. It is
  refused at submission.

Refused first as the draft's `PUT` is (`member.not_author`, `member.not_draft`, `member.stale`), then:

| Refusal                                    | When                                                                                                                                            |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 422 `member.identifier_type_repeated`      | Two of one type                                                                                                                                 |
| 422 `member.identifier_type_not_allowed`   | A registration number for an individual; anything but an email address for a joint member; a national ID or a passport for a group or a company |
| 422 `member.identifier_expiry_not_allowed` | An expiry date on anything but a national ID or a passport                                                                                      |
| 422 `member.identifier_invalid`            | A value that can't be one of its type. Only the platform's text says which type                                                                 |
| 409 `data_keys.unavailable`                | The values cannot be protected                                                                                                                  |

## `GET /api/v1/members/{member_id}/related-parties`

`member_id`, `row_version`, `masked` and `related_parties`, in the order they were added and at most 20 stated in
one save: `id`, `relation_kind` (`NEXT_OF_KIN`, `NOMINEE`, `BENEFICIARY`), `full_name`, `relationship`, `contact`,
`allocation_percent` (a nominee's share, decimal text with two places), `date_of_birth`, `guardian_name`,
`guardian_contact`, `identification_type` (`NATIONAL_ID`, `PASSPORT`, `BIRTH_CERTIFICATE`) and
`identification_number`. Contacts and identification numbers are masked as identifiers are. Names and dates are not.

## `PUT /api/v1/members/{member_id}/related-parties`

Replaces everybody a draft names: somebody left out is removed. Needs `member.capture` as the draft's `PUT` does,
takes an `Idempotency-Key`, and answers `{id, status, row_version}`.

- `row_version`, the member's own, and `related_parties`, at most 20, each as it is read without its `id`:
  `relation_kind`, `full_name` (200) and `relationship` (60) required; `contact`, `guardian_name` and
  `guardian_contact` 200; `identification_number` 40; `allocation_percent` decimal text; `date_of_birth` not in the
  future. A blank text is refused: leave it out.
- Somebody stated exactly as they are recorded keeps their `id`. Anybody changed is a new person: a new `id`, read after
  the others.
- A draft may have no next of kin and shares under 100.00. Submission asks for one next of kin and, when there are
  nominees, shares of exactly 100.00.

Refused first as the draft's `PUT` is (`member.not_author`, `member.not_draft`, `member.stale`), then, naming nobody:

| Refusal                                | When                                                                                      |
| -------------------------------------- | ----------------------------------------------------------------------------------------- |
| 422 `member.identification_invalid`    | A number that can't be one of its document (a birth certificate's may hold `/`, `-`, `.`) |
| 422 `member.allocation_not_allowed`    | A share for somebody who is not a nominee                                                 |
| 422 `member.nominee_incomplete`        | A nominee without a share, a contact or a date of birth                                   |
| 422 `member.allocation_invalid`        | A share outside 0.01 to 100.00, or with more than two decimals                            |
| 422 `member.guardian_incomplete`       | A guardian's name without a contact, or the reverse                                       |
| 422 `member.identification_incomplete` | A document without a number, or the reverse                                               |
| 422 `member.guardian_required`         | A nominee under 18 **on the business date** with no guardian                              |
| 422 `member.allocation_exceeded`       | Shares over 100.00 together                                                               |
| 409 `member.business_date_missing`     | A nominee without a guardian, and no business date to measure their age at                |
| 409 `data_keys.unavailable`            | The protected values cannot be protected                                                  |

## What an application can be, and what it still lacks

| Route                                 | Permission                               | Answer                                                                                |
| ------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------- |
| `GET /api/v1/members/capture-options` | `member.capture`, anywhere               | `member_types`, `languages`, `default_language` (always `en`), `blocked_by`           |
| `GET /api/v1/members/{id}/readiness`  | `member.capture`, at the member's branch | `member_id`, `row_version`, `requirements`, `warnings`, `blocked_by`; a `DRAFT` alone |

A requirement is `{code, section, item}`. `code` is the refusal submission would answer, `section` where it is put right (`BRANCH`,
`BY_LAWS`, `SIGNATORIES`, `PERSONAL_DETAILS`, `ADDRESS`, `IDENTIFIERS`, `DOCUMENTS`, `RELATED_PARTIES`, `CONSENT`), and `item` a document or
identifier type (`NATIONAL_ID|PASSPORT` for either), never a value. Warnings are `NO_PHONE` and `SIGNATORY_NOT_COUNTING`, and hold nothing up.

`blocked_by` holds the codes of sources without a value: `member.business_date_missing`, `member.bylaw_version_missing`,
`member.bylaw_parameter_missing`, `regulatory.binding_missing`, `regulatory.parameter_missing`. No seeded pack states the KYC keys yet, so
every individual's, group's and company's readiness holds the last one and `submit` answers 409 with it. An identity number another member
holds is found by `submit` alone. Refusals: 409 `member.not_draft`, 409 `member.erased`.

## Acts on an application, and its history

`POST /api/v1/members/{id}/submit` with `{row_version}` sends a `DRAFT` for checking (`SUBMITTED`), by its author with `member.capture` at the
branch, selected in the session. It runs the checks of `readiness` and refuses with the first thing missing: 422 with the requirement's `code`,
and its `item` as the violation's `field`. It takes the identity numbers, so one another member holds is 409 `member.identifier_duplicate`,
`field` its type. A source without a value is 409 with the code `blocked_by` holds. Before those come the draft's own refusals: 403
`member.not_author`, 409 `member.not_draft`, `member.stale` and `member.erased`.

`POST /api/v1/members/{id}/identifiers/{identifier_id}/verifications` records one check of an identity number of a `SUBMITTED` application:
`{row_version, outcome: VERIFIED | NOT_VERIFIED, document_seen, document_number}`. It needs `member_identity.verify` at the branch, selected in
the session, and somebody other than who started or submitted it (403 `member.verifier_is_maker`). `document_seen` is the one document that
proves the number (`NATIONAL_ID_CARD`, `PASSPORT`, `TAX_CERTIFICATE`, `REGISTRATION_CERTIFICATE`; 422 `member.document_not_matching`), and
`document_number` what the officer types from it, needed to verify only. Another number is 422 `member.identifier_mismatch` and records
nothing. A phone number and an email address are never checked. At most 30 a minute each. `GET` on the same path pages the checks, newest
first: `id`, `source`, `outcome`, `document_seen`, `external_reference`, `fallback_reason`, `verified_by` (an id, MG-22), `verified_at`.

`POST /api/v1/members/{id}/complete-verification` with `{row_version}` moves `SUBMITTED` to `UNDER_REVIEW` once every such number is verified,
else 422 `member.identifier_not_verified`, `field` its type. It is the same person's act; a joint membership has no number, and needs it too.

`POST /api/v1/members/{id}/return`, `/reject` (`{row_version, reason}`), `/approve` and `/admit` (`{row_version}`) are the decisions, by somebody
with `member.approve` at the branch, selected in the session, other than who started or submitted it (403 `member.checker_is_maker`). Whoever
approved may admit.

| Act       | From                        | To         | Refused with                                                                                                                              |
| --------- | --------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `return`  | `SUBMITTED`, `UNDER_REVIEW` | `DRAFT`    | 409 `member.not_returnable`. Its numbers are free and unverified again                                                                    |
| `reject`  | `UNDER_REVIEW`              | `REJECTED` | 409 `member.not_under_review`. Its numbers are free, its employments and signatories end                                                  |
| `approve` | `UNDER_REVIEW`              | `APPROVED` | the same, and 422 for a number not verified, anything expired (`field` its type) or a closed branch                                       |
| `admit`   | `APPROVED`                  | `ACTIVE`   | 409 `member.not_approved`; what changed since (consent, by-laws, signatories, branch); the entrance fee (chunk 16) and any `accounting.*` |

`admit` gives the member number and `admitted_on`, the business date: read the member for them.

`GET /api/v1/members/{id}/admission-fee` (`member.view`, target-aware) is what a member is, or was, charged: `state`, `amount` (a decimal
string), `currency_code`, `bylaw_version_number`, `payment_reference_recorded`, `problems`, `warnings`, `other_members_with_reference` and
`journal` (`{id, reference}`). `DUE` is posted by `admit`; `POSTED` has its journal, which `journal.view` opens; `NONE` charges nothing; and
`UNKNOWN` can't be read, `problems` saying why (no business date, no by-laws). `problems` of a `DUE` fee are what `admit` would refuse:
`member.admission_branch_not_selected`, `member.payment_reference_missing`, `member.admission_fee_currency`. A missing posting rule, account
or period shows at `admit` alone, as an `accounting.*` 409. `PAYMENT_REFERENCE_ALREADY_USED` only warns. The fee is that of the by-laws the
application was submitted under. A rule whose legs name roles is posted with the approved mapping set whose id is in the setting
`member_fee_mapping_set_id`.

`POST /api/v1/members/{id}/withdraw` with `{row_version, reason}` (a reason of 1 to 500 characters; the screen asks for 3) and an
`Idempotency-Key` gives up a `DRAFT` or an `APPROVED` application, and answers `{id, status, row_version}`. Its author needs
`member.capture` at the member's branch, and anybody else, or an author without it, `member.approve`. The identity numbers are free again and
its employments and signatories end. Refusals: 409 `member.not_withdrawable`, `member.stale` and `member.erased`; 422
`member.reason_required`.

`GET /api/v1/members/{id}/transitions` (`member.view`, target-aware, `page` and `size`) is what happened to the member, the newest first:
`id`, `transition`, `from_status`, `to_status`, `occurred_at`, `actor_id` and `reason`. Only a return, a rejection and a withdrawal carry a
reason, and none does once the member is erased. An actor is an id alone (MG-22).

## The entry a refusal names

A save that replaces a set (`identifiers`, `related_parties`, `employments`, `signatories`) names the one entry it refuses in
`violations[0].field`, as `identifiers[2]`: its place in the request, from 0. A rule of the whole set, such as shares over 100.00 or a
limit reached, names none. The `message` beside it is the platform's text and is never shown.

## Refusals of the three record reads

| Refusal                     | When                                                                                                     |
| --------------------------- | -------------------------------------------------------------------------------------------------------- |
| 400 `invalid_parameter`     | The id is not a UUID                                                                                     |
| 403 `forbidden`             | `member.view` is held nowhere; or, for a branch-scoped reader, the member is another branch's or unknown |
| 404 `resource_not_found`    | A tenant-wide reader names an unknown member                                                             |
| 409 `data_keys.unavailable` | A protected value cannot be opened                                                                       |

## Changes to an admitted member: `/api/v1/members/{member_id}/changes`

Checked at platform `ab99835` (issue 545 and pull request 808): `MemberChangeController`, `MemberChangeApprovalService`.
Only an `ACTIVE`, `DORMANT`, `SUSPENDED` or `EXITING` member can be changed, and one change waits at a time (`pending_change_id` on the member).

| Route                                         | Needs                                                                                 |
| --------------------------------------------- | ------------------------------------------------------------------------------------- |
| `GET /member-changes`                         | `member.view`, target-aware                                                           |
| `GET .../changes`, `GET .../changes/{id}`     | `member.view` at the member's branch                                                  |
| `GET .../changes/{id}/documents/{id}/content` | As the member's own documents; every open but a photo's is audited                    |
| `POST .../changes`, file writes               | `member.capture` at the member's branch, and at the new one for a move                |
| `POST .../withdraw`                           | `member.capture` at the member's branch alone, a move's too, and only who proposed it |
| `POST .../approve`, `.../reject`              | `member_change.approve` at the same branches; never who proposed it                   |

- **The queue** takes one `status` (`PENDING` when none is named, any other word 400), `page` and `size` (25), the oldest first. A row has the
  member's number and name. **A member's own list** has every status, the newest first, with `decided_by` and `decided_at`.
- `sections`: `HOME_BRANCH`, `IDENTITY`, `ADDRESSES`, `LANGUAGE`, `IDENTIFIERS`, `RELATED_PARTIES`, `EMPLOYMENT`, `SIGNATORIES`, `DOCUMENTS`.
- **One change** adds `decision_reason`, `values` and `documents`. `values` has `{ old, new, changed_fields }` for each section stated, `null` for
  the others, and is `null` whole once the member is erased. The old side is always masked, the new one too but for its proposer while it
  waits. A set's entries carry `changed`. `home_branch` has the codes and names of both branches, `null` where the reader can't see one.
- `readiness` is what a pending change still needs, `null` once it is decided: `requirements` (`{ code, section, item }`, as an application's)
  and `blocked_by`, the codes of what else stops an approval, such as `member.change_stale`.
- What the proposer sees of the new side leaves out any hidden value the record already had: it stays masked.
- A **document** lists what it `replaces`: the files it names, and the current photo or signature for a new one.
- `row_version` is the **change's** on every act. Withdraw and approve take nothing else but `confirmations`; reject takes a `reason` (at most 500).
- `confirmations`: `{ identifier_type, value }` for each number the change writes but an email, typed again.

Approval refuses in this order. What the change still needs is on its `readiness` before that.

| Refusal                                                                          | When                                                          |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| 409 `member.change_not_pending`                                                  |                                                               |
| 409 `member.change_stale`                                                        | The version differs, or the member no longer has the old side |
| 403 `member.change_checker_is_proposer`                                          |                                                               |
| 409 `member.business_date_missing`, `member.change_not_allowed`, `member.erased` |                                                               |
| 422 `member.change_empty`                                                        | Files were declared and none was added                        |
| 422 `member.confirmation_not_expected`, `_required`, `_mismatch`                 | Without saying which number                                   |
| 422 `member.document_expired`                                                    | A file of the change; the type in `violations[0].field`       |
| 422 `member.document_required`                                                   | See below; the type in `violations[0].field`                  |
| 409 `member.identifier_duplicate`, `member.payroll_number_duplicate`             |                                                               |
| 422 the refusals of submission, 409 `regulatory.*`                               | What the touched sections then lack                           |

A change needs, among its own files: `ID_SCAN` for a new national ID or passport number, `REGISTRATION_CERTIFICATE` for a registration number,
`MANDATE` for signatories, and `SIGNED_FORM` for any difference in the phone number, the nominees or the beneficiaries.
Withdraw is its proposer's (403 `member.change_not_proposer`).

**Proposing one** is `POST .../changes` with the member's `row_version` and the sections that change: `home_branch_id`, `identity`
(`{ person }` or `{ name }`), `addresses` (2), `preferred_language`, `identifiers` (6), `related_parties` (20), `employments` (20), `signatories`
(`{ mandate_rule, signatories }`, 50) and `documents: true` for room for files. At most 30 a minute. It answers 201 with the change's `id` and
`row_version`. It refuses in the order of the table below.

A set is stated whole, but nobody has to know a hidden value to keep it. `kept_identifier_ids`, `kept_related_party_ids` and
`kept_employment_ids` name entries that stay as they are, by their `id`. `amended_related_parties` (`{ related_party_id, party }`) changes a person in
place: a `contact`, `guardian_contact` or `identification_number` left out stays as it is held, the last only while `identification_type` does.
`amended_employments` (`{ employment_id, employment, remove_payroll_number }`) does the same for an employment: a `payroll_number` left
out stays as it is held while the employer is the same, and `remove_payroll_number: true` takes it off.
The set is what is stated, then what is amended, then what is kept, and a refusal names a place in that order. 422
`member.kept_entry_unknown` is an id the member doesn't hold or one named twice; 422 `member.too_many_entries` counts them all.

| Refusal                                                                       | When                                                       |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 409 `member.change_not_allowed`, `member.erased`                              | The status, or the erasure                                 |
| 409 `member.stale`                                                            | The member changed since it was read                       |
| 409 `member.change_pending`                                                   |                                                            |
| 403, 422 `member.home_branch_not_active`                                      | A move, at the new branch                                  |
| The refusals of a draft's own section; `signatories.signatories[n]` names one |                                                            |
| 422 `member.change_too_large`                                                 |                                                            |
| 422 `member.change_empty`                                                     | **Any** section stated is what the member has, or none was |

**Its files** are its proposer's, on the change's `row_version`: `POST .../changes/{id}/documents/{type}?row_version&expires_on&replaces` (the file
as the whole body; `replaces` names a current document of the type, up to 5 times) and `POST .../documents/{id}/remove`. Every type but
`PROOF_OF_PAYMENT` and `DEATH_RECORD`. 409 `member.change_documents_not_declared`, `member.document_limit_reached`; 422
`member.document_replacement_invalid`. Files can't be declared later, so every proposal here has room for them.

## Standing and KYC reviews (#546)

`GET /api/v1/members/{member_id}/kyc-reviews/readiness` (`member.view`, target-aware) is what the open review still needs, in the shape of a
change's `readiness`, and 404 where none is open. `member.identifier_not_verified` in `blocked_by` stops the approval alone.

`GET /api/v1/members/{member_id}/standing` (`member.view`, target-aware) answers `member_id`, `status` (`NOT_ADMITTED`, `ACTIVE`,
`DORMANT`, `SUSPENDED`, `EXITING`, `EXITED`), `kyc_current`, `kyc_due_on` (`dd-MM-yyyy`, the open review's date, or `null`),
`restrictions` (`NOT_ACTIVE` with every status but `ACTIVE`, `SUSPENDED`, `DORMANT`, `EXITING`, `KYC_EXPIRED`,
`SIGNATORIES_INSUFFICIENT`) and `mandate` (`null` for an individual, else `mandate_rule`, `required_signatories`,
`counted_signatories`, `mandate_satisfied`). KYC stops being current the day after a review is due, or after an identity number or
an identity, registration or mandate document expires.

| Method and path                                                | Permission                                 | Answer                                 |
| -------------------------------------------------------------- | ------------------------------------------ | -------------------------------------- |
| `GET /members/{member_id}/kyc-reviews?page&size`               | `member.view`, target-aware                | A page, the newest first               |
| `GET /kyc-reviews?status&due_before&overdue&page&size`         | `member.view`, target-aware                | Open reviews, the earliest due first   |
| `POST /members/{member_id}/kyc-reviews/{review_id}/submit`     | `member.capture` at the home branch        | `{id, member_id, status, row_version}` |
| `POST .../withdraw`                                            | the same, by who submitted it              | the same                               |
| `POST .../approve`, `POST .../return` (with a `reason`, 1-500) | `member_change.approve` at the home branch | the same; never by who submitted it    |

- A review is `DUE`, `PENDING_APPROVAL`, `COMPLETED` or `CANCELLED`. A member has at most one that is open, always the newest. A
  completed one has an `outcome`: `CONFIRMED`, or `UPDATED` when a change to the member was approved since the last review.
- The queue takes `status` `DUE` or `PENDING_APPROVAL` alone. `due_before` is `dd-MM-yyyy` and exclusive. `overdue` needs a business
  date (`409 member.business_date_missing`).
- `row_version` is the review's. Each act needs the code in the selected context, as every member mutation does.
- Submit and approve need an active, dormant or suspended member, no pending change, and the identity numbers and documents that the
  pack asks for, none expired. They name the first thing missing, with the application's codes.
- Refusals: `409` `member.kyc_review_not_due`, `not_pending`, `stale`, `not_allowed`, `member.change_pending`; `403`
  `member.kyc_review_not_submitter`, `member.kyc_review_checker_is_submitter`.
- No seeded pack states `kyc_refresh_months` yet. Without it nobody has a review.

## Message templates: `/api/v1/tenant/notification-templates`

`GET` lists the texts of the messages to applicants and members, the institution's own first, then the platform's 46,
each half by event, channel and language. Needs `notification_template.view` tenant-wide. Filters `event_code`,
`channel` (`SMS`, `EMAIL`) and `language`, with `page` and `size` (25). There is no read of one: all three filters
together return at most the institution's text and the platform's.

- `id`, `event_code`, `channel`, `language`, `subject` (null for an SMS), `body`, `active`, `scope` (`PLATFORM`,
  `TENANT`), `updated_at`, `row_version`, and the event's `placeholders` and `required_placeholders`.

`PUT /{event_code}/{channel}/{language}` creates or replaces the institution's text and answers it. Needs
`notification_template.manage` tenant-wide, and takes an `Idempotency-Key`. Its optional
`row_version` is the institution's own text's as read: 409 `notification.template_stale` when it moved, or when there is none.
**Without it whatever is stored is replaced**, so it is left out for a first text alone.

- `subject` (200, an email's only and required there), `body` (4,000; an SMS 480) and `active`. An inactive text is kept
  and the platform's is sent. The same content again changes nothing.
- A text holds `{placeholder}` names of its event only.
- The language sent is the member's own, then the pack's default, then English.

| Refusal                                          | When                                                                           |
| ------------------------------------------------ | ------------------------------------------------------------------------------ |
| 404 `resource_not_found`                         | An unknown event, or a channel it is not sent on                               |
| 409 `notification.business_date_missing`         | No business date to read the pack on                                           |
| 422 `notification.template_language_unsupported` | The pack does not have the language; a stored text can still be switched off   |
| 422 `notification.template_subject_invalid`      | An email without a one-line subject, or an SMS with one                        |
| 422 `notification.template_body_invalid`         | Too long, or a control character other than a line feed                        |
| 422 `notification.template_placeholder_invalid`  | An unknown placeholder, a stray brace, or a confirmation code without `{code}` |

### The platform's defaults: `/api/v1/platform/notification-templates`

In the platform organisation alone (`403 platform_context_required`). `GET` lists the platform's 46 texts, with the same filters and rows,
under `notification_template.view`. `PUT /{event_code}/{channel}/{language}` rewrites one under `notification_default_template.manage`
(platform super administrators only), and takes `subject`, `body` and `row_version`, which is required. A default is neither created nor
switched off: a key without one is `404 resource_not_found`, and a version that has moved `409 notification.template_stale`. The text rules
and their `422`s are those above. The change applies at once to every institution without its own text.

## Employers: `/api/v1/tenant/employers`

Read at `8161a2e` (platform pull request 775, `777d781`: `EmployerController`, `EmployerService`, `EmployerDecisions`,
`EmployerChecks`, `V84`). The institution's register of employers. Every registration and every change is proposed by
one person and decided by another, and **one proposal waits at a time**. The proposal is part of the employer: there is
no separate request to read, and no history of earlier ones.

### Permissions

All three are new in `V84`, module `member`, scope `TENANT`. Only the administrator roles are seeded with them.

| Code               | Kind     | Risk   | Needs the view  | Where it is checked                                                                       |
| ------------------ | -------- | ------ | --------------- | ----------------------------------------------------------------------------------------- |
| `employer.view`    | VIEW     | LOW    |                 | **Anywhere**: held at one ACTIVE branch, it reads the whole register                      |
| `employer.manage`  | MUTATION | MEDIUM | `employer.view` | In the selected context by the route, then **tenant-wide, with the view**, by the service |
| `employer.approve` | MUTATION | HIGH   | `employer.view` | As `employer.manage`                                                                      |

An employer has no branch. A mutation code held at a branch only is always refused, whichever branch is selected.

### An employer

Every route answers this, the mutations included (as the employer stands after the act). Every field is always present.

| Field                     | Type             | Note                                                                                       |
| ------------------------- | ---------------- | ------------------------------------------------------------------------------------------ |
| `id`                      | UUID             |                                                                                            |
| `code`                    | string           | Never changes. Unique among employers that are not `REJECTED` or `WITHDRAWN`               |
| `name`                    | string           | The approved name; of a registration still waiting, the name asked for                     |
| `check_off_code`          | string or null   | The approved one. Several employers may share one                                          |
| `status`                  | string           | `PENDING_APPROVAL`, `ACTIVE`, `INACTIVE`, `REJECTED`, `WITHDRAWN`                          |
| `proposed_name`           | string or null   | Set while a change waits, **also when only the check-off code changes**                    |
| `proposed_check_off_code` | string or null   | With `proposed_name` set, null means that the code will be removed (or that there is none) |
| `proposed_status`         | string or null   | `INACTIVE` while a deactivation waits, `ACTIVE` while a reactivation does                  |
| `proposed_by`             | UUID             | Who made the **latest** proposal, decided or not. An id only                               |
| `decided_by`              | UUID or null     | Null exactly while something waits. The proposer's own id after a withdrawal               |
| `decided_at`              | datetime or null | Set with `decided_by`, in UTC                                                              |
| `decision_reason`         | string or null   | The reason of a rejection. It stays on an `ACTIVE` employer until the next proposal        |
| `proposal_withdrawn`      | boolean          | Whether the latest proposal was withdrawn                                                  |
| `row_version`             | integer          | 0 on registration, and one more with every act                                             |

- **What waits** is not named: `status` `PENDING_APPROVAL` is a registration, `proposed_name` a change, and
  `proposed_status` a deactivation or a reactivation. Never two together.
- **How the last proposal ended**, while `decided_by` is set: `proposal_withdrawn` true is a withdrawal, a
  `decision_reason` a rejection, neither an approval. Which proposal that was is not on the record (the audit row's
  `proposal` says).
- There is no date of registration or of a proposal, although the platform stores one.

### States

| Waiting      | Proposed on          | Approved                             | Rejected                     | Withdrawn                     |
| ------------ | -------------------- | ------------------------------------ | ---------------------------- | ----------------------------- |
| Registration | (new)                | `ACTIVE`                             | `REJECTED`, its code is free | `WITHDRAWN`, its code is free |
| Change       | `ACTIVE`, `INACTIVE` | `name` and `check_off_code` replaced | As it was before             | As it was before              |
| Deactivation | `ACTIVE`             | `INACTIVE`                           | Stays `ACTIVE`               | Stays `ACTIVE`                |
| Reactivation | `INACTIVE`           | `ACTIVE`                             | Stays `INACTIVE`             | Stays `INACTIVE`              |

- `employer.manage` registers, changes, deactivates, reactivates and withdraws. `employer.approve` approves and rejects.
- The proposer never approves or rejects, whatever they hold. Only the proposer withdraws.
- `REJECTED` and `WITHDRAWN` are final: nothing can be done to one, and the employer is registered again as a new one.
- Until it is decided a proposal changes nothing: an employer whose deactivation waits still takes employments, and the
  employments read shows the approved name.
- A waiting proposal cannot be edited. The proposer withdraws it and proposes again.
- Members employed by an employer do not stop its deactivation, and nothing says how many there are.

### `GET /api/v1/tenant/employers`

One page of employers, by `code` and then `id`. No other order. Needs `employer.view`, held anywhere.

| Query          | Meaning                                                                                                                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status`       | One status. **Left out, rejected and withdrawn registrations are listed as well.**                                                                                                                                        |
| `pending`      | `true`: only what waits for a second person, all four kinds, whatever the status. `false`: only the rest                                                                                                                  |
| `q`            | Part of the approved name or of the code, case ignored: at most 200 characters after trimming, blank means no filter. `%` and `_` are ordinary characters. A waiting new name and the check-off code are **not** searched |
| `page`, `size` | 0 and 25 when left out; `size` 1 to 100                                                                                                                                                                                   |

Filters combine. `status=INACTIVE&pending=true` is the waiting reactivations, and changes to inactive employers.

| Refusal                             | When                                                                       |
| ----------------------------------- | -------------------------------------------------------------------------- |
| 400 `invalid_parameter`             | An unknown `status`, a `pending` that is not a boolean, a bad page or size |
| 403 `forbidden`                     | `employer.view` is held nowhere                                            |
| 422 `member.employer_value_invalid` | `q` is too long, or holds a control or invisible formatting character      |

### `GET /api/v1/tenant/employers/{employer_id}`

One employer. Needs `employer.view`, held anywhere. 400 `invalid_parameter` for an id that is not a UUID, 403
`forbidden` without the view, 404 `resource_not_found` for an unknown id or another institution's.

### `POST /api/v1/tenant/employers`

Registers an employer, which waits as `PENDING_APPROVAL`. Answers 201 and the employer. Needs `employer.manage`. Takes
an `Idempotency-Key`.

| Field            | Required | Rule                                                                                                                    |
| ---------------- | -------- | ----------------------------------------------------------------------------------------------------------------------- |
| `code`           | yes      | At most 40 characters as typed. Kept in capitals without spaces: `A-Z`, `0-9`, `/`, `.` and `-`, with a letter or digit |
| `name`           | yes      | 1 to 200 characters, trimmed; no control character (a line break included) or invisible one                             |
| `check_off_code` | no       | As `code`. Blank or left out means none                                                                                 |

So `e-1` is stored as `E-1`, and `co 1` as `CO1`: show what the answer holds. A shared check-off code is accepted and
nothing says that another employer has it.

| Refusal                             | When                                                                                                   |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 403 `forbidden`                     | `employer.manage` or `employer.view` is not held tenant-wide, or the first not in the selected context |
| 400 `validation_failed`             | `code` or `name` missing or blank, or a text too long as typed; the field is named                     |
| 422 `member.employer_value_invalid` | A character that is not allowed. Only the platform's text says which field                             |
| 409 `member.employer_code_taken`    | An employer that is waiting, active or inactive has the code                                           |

### `PUT /api/v1/tenant/employers/{employer_id}`

Proposes a new name and check-off code. Answers 200 and the employer, its `name` still the old one. Needs
`employer.manage`. Takes an `Idempotency-Key`. The code cannot be changed: a `code` in the body is refused.

| Field            | Required | Rule                                                                           |
| ---------------- | -------- | ------------------------------------------------------------------------------ |
| `row_version`    | yes      | The version it was read at                                                     |
| `name`           | yes      | As on registration. Send the current name when only the check-off code changes |
| `check_off_code` | no       | As on registration. **Left out or blank, it proposes to remove the code**      |

After the 403 and 400 above, in this order:

| Refusal                              | When                                                   |
| ------------------------------------ | ------------------------------------------------------ |
| 404 `resource_not_found`             | An unknown employer                                    |
| 409 `member.employer_stale`          | It changed since it was read                           |
| 409 `member.employer_change_pending` | Something waits already, a registration included       |
| 409 `member.employer_not_changeable` | It is `REJECTED` or `WITHDRAWN`                        |
| 422 `member.employer_value_invalid`  | A character that is not allowed                        |
| 422 `member.employer_unchanged`      | Both values, after the clean-up, are the approved ones |

### `POST .../{employer_id}/deactivate` and `.../reactivate`

Propose the other status. Body `{row_version}`; no reason is asked for or kept. Answer 200 and the employer. Need
`employer.manage`, take an `Idempotency-Key`, and refuse as the `PUT` does (404, `employer_stale`,
`employer_change_pending`). `member.employer_not_changeable` is then any status but `ACTIVE` for a deactivation, and
any but `INACTIVE` for a reactivation.

### `POST .../{employer_id}/approve`, `.../reject` and `.../withdraw`

End what waits, whichever proposal it is. Answer 200 and the employer. Take an `Idempotency-Key`. `approve` and
`reject` need `employer.approve`, `withdraw` needs `employer.manage`.

- `approve` and `withdraw`: `{row_version}`. No remark is taken.
- `reject`: `{row_version, reason}`. The reason is one line of 1 to 500 characters after trimming, required.

In the order the platform checks:

| Refusal                               | When                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------- |
| 400 `validation_failed`               | No `row_version`, or a negative one                                                   |
| 403 `forbidden`                       | The code or its view is not held tenant-wide, or the code not in the selected context |
| 422 `member.employer_reason_required` | `reject`: no reason, or a blank one (a 422, not a field error)                        |
| 422 `member.employer_reason_too_long` | `reject`: over 500 characters                                                         |
| 422 `member.employer_value_invalid`   | `reject`: a line break or another control character in the reason                     |
| 404 `resource_not_found`              | An unknown employer                                                                   |
| 409 `member.employer_stale`           | It changed since it was read: also when somebody else has just decided it             |
| 409 `member.employer_not_pending`     | Nothing waits                                                                         |
| 403 `member.employer_self_decision`   | `approve`, `reject`: the caller proposed it                                           |
| 403 `member.employer_not_proposer`    | `withdraw`: somebody else proposed it                                                 |

### Rules of every employer mutation

- A repeat with the same key and body answers the first answer again. The same act with a new key is
  `member.employer_stale`, because the first one moved the version. The same key with another body, path or person is
  409 `idempotency_key_reused`; one still running is 409 `idempotency_request_in_progress`.
- An unknown field in a body, or JSON that cannot be read, is 400 `invalid_json`, with no field named.
- An unnamed 403 is the route's check in the selected context. The service's says `Missing permission: <code>.`

### What they write to the logs

Audit rows (`audit.view`). None holds a name, a code, a reason or a payroll number.

| Action                | Resource   | When                                              |
| --------------------- | ---------- | ------------------------------------------------- |
| `employer.create`     | `EMPLOYER` | A registration                                    |
| `employer.change`     | `EMPLOYER` | A change is proposed                              |
| `employer.deactivate` | `EMPLOYER` | A deactivation is proposed                        |
| `employer.reactivate` | `EMPLOYER` | A reactivation is proposed                        |
| `employer.approve`    | `EMPLOYER` | Approved, or `DENIED` to the proposer             |
| `employer.reject`     | `EMPLOYER` | Rejected, or `DENIED` to the proposer             |
| `employer.withdraw`   | `EMPLOYER` | Withdrawn, or `DENIED` to anyone but the proposer |

An employer row is of severity `HIGH`, with `status`, `rowVersion`, `proposal` (`REGISTRATION`, `CHANGE`, `DEACTIVATION`,
`REACTIVATION`) and, when refused, `refusalCode`. `employer.approve` is both an action and a permission code.

Configuration changes (`config_change.view`), module `member`, one row per column:

| `entity_type` | `table_affected` | Columns                                                                                                                                                                                             |
| ------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EMPLOYER`    | `employer`       | `code`, `name`, `check_off_code`, `status`, `proposed_name`, `proposed_check_off_code`, `proposed_status`, in clear. A proposal and its decision each write rows; `approved_by` only on an approval |

## A member's employments: `/api/v1/members/{member_id}/employments`

From `MemberEmploymentController`, `MemberEmploymentService` and `MemberEmploymentRules`. No new permission: the read is
the member's (`member.view`), the write the draft's (`member.capture`). Neither needs an `employer.*` code, but
choosing an employer does: only the employer list answers with ids, and that needs `employer.view`.

### `GET /api/v1/members/{member_id}/employments`

`member_id`, `row_version` (the member's own), `masked` and `employments`, by `from_date` and then id, not paginated (at
most 20). Needs `member.view`, **target-aware** on the member's home branch. It is served for a member of any status.

| Field            | Type           | Note                                                                                          |
| ---------------- | -------------- | --------------------------------------------------------------------------------------------- |
| `id`             | UUID           | An amended employment gets a new one                                                          |
| `employer_id`    | UUID           |                                                                                               |
| `employer_code`  | string         |                                                                                               |
| `employer_name`  | string         | The approved name today, not the one when it was recorded. The employer's status is not given |
| `payroll_number` | string or null | Whole only for the author of a `DRAFT` (`masked: false`); masked for everyone else            |
| `from_date`      | date           | `dd-MM-yyyy`                                                                                  |
| `to_date`        | date or null   | `dd-MM-yyyy`, the last day included. Null while it goes on                                    |

- A past employment is still listed. One that was removed or replaced is not, and no staff read shows it (only an access
  request's export does).
- A masked payroll number shows its last four characters, and never more than half of it.
- `masked` is true for everybody but the author, also when there is no payroll number or no employment.

Its refusals are those of the record reads: 400 `invalid_parameter`, 403 `forbidden`, 404 `resource_not_found` (a
tenant-wide reader only) and 409 `data_keys.unavailable`.

### `PUT /api/v1/members/{member_id}/employments`

Replaces the whole set a **draft** holds, by its author: what is left out goes, and an unchanged employment keeps its
row. Needs `member.capture` as the draft's `PUT` does: by the route in the selected context, then by the service, with
`member.view`, at the member's home branch. Takes an `Idempotency-Key`, and answers `{id, status, row_version}`,
the member's.

- `row_version`: the member's own, required. Every save moves it, one that changes nothing included, so the other
  sections' forms need a new read.
- `employments`: required, at most 20; `[]` removes them all.

| Field            | Required | Rule                                                                                                                                                                              |
| ---------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `employer_id`    | yes      | An `ACTIVE` employer (below)                                                                                                                                                      |
| `payroll_number` | no       | 1 to 60 characters as typed; kept in capitals without spaces, 1 to 40 of `A-Z`, `0-9`, `/`, `.` and `-`, with a letter or digit. Leave it out when there is none: `""` is refused |
| `from_date`      | yes      | `dd-MM-yyyy`, year 1 to 9999. It may be in the future                                                                                                                             |
| `to_date`        | no       | `dd-MM-yyyy`, not before `from_date`. The last day, included                                                                                                                      |

- **Several employers at once are allowed.** Two periods of one employer may not share a day: after one that ends on the
  31st, the next starts on the 1st. An employment with no end is the employer's last.
- **Only an `ACTIVE` employer takes a new employment**, one whose deactivation waits included. `PENDING_APPROVAL`,
  `REJECTED`, `WITHDRAWN`, `INACTIVE` and unknown employers are refused alike.
- **An employment already recorded with an employer that is now `INACTIVE`** may be kept, removed, ended or ended sooner,
  and its payroll number corrected. Its start may not change, its end may not move later or be cleared, and once removed
  it cannot be put back.
- **A payroll number is one employment's per employer on each day**, across the institution's members, drafts and
  withdrawn applications included. It can be used again from the day after an employment's `to_date`, or once that
  employment is removed.

Refused first as the draft's `PUT` is, in this order: 403 `forbidden`, 404 `resource_not_found`, 403 `member.not_author`,
409 `member.erased`, 409 `member.not_draft`, 409 `member.stale`. Then, never saying which entry:

| Refusal                                      | When                                                                                                                 |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 422 `member.employment_not_allowed`          | The member is not an individual, and the set is not empty                                                            |
| 422 `member.employment_period_invalid`       | It ends before it starts, or a year is out of range                                                                  |
| 422 `member.employment_periods_overlap`      | Two periods of one employer share a day, the same employment stated twice included                                   |
| 422 `member.payroll_number_invalid`          | A payroll number that cannot be one                                                                                  |
| 409 `data_keys.unavailable`                  | A payroll number cannot be protected                                                                                 |
| 422 `member.employment_employer_unavailable` | An employer that does not take it                                                                                    |
| 409 `member.payroll_number_duplicate`        | Another employment of the employer has the number on one of the days. No member is named, and the attempt is audited |

Before all of them, 400 `validation_failed` names a missing or over-long field, and 400 `invalid_json` is a date in
another form, an impossible date, a `null` entry or an unknown field.

**An `ACTIVE` member's employments cannot be changed.** Only a `DRAFT`'s can, by the person who captured it; changes to an
admitted member are platform issue 545.

**The home branch** decides who may read and write them, nothing else: an employer belongs to no branch, so any draft may
name any `ACTIVE` one. Moving a draft to another branch keeps its employments.

### What it writes to the logs

`member.employments_replace` on the `MEMBER`: saved (`employmentCount`), or `DENIED` to anyone but the author and for a
payroll number already registered. The change log holds one `MEMBER_EMPLOYMENT` row per column, **all masked**, `ADD` and
`DELETE` only, under the employment's own id.

## `GET /api/v1/members/{member_id}/signatories`

Who signs for a joint, group or corporate member. Needs `member.view`, **target-aware** on the member's home branch.
Not paged: at most 50. An `INDIVIDUAL` answers an empty set and a `null` rule, not an error.

| Field                  | Type            | Note                                                             |
| ---------------------- | --------------- | ---------------------------------------------------------------- |
| `member_id`            | UUID            |                                                                  |
| `row_version`          | integer         | The member's, for the `PUT`                                      |
| `mandate_rule`         | string or null  | `ANY_ONE`, `ANY_TWO`, `ALL`; `null` until set                    |
| `required_signatories` | integer or null | How many must count; `null` without a rule                       |
| `counted_signatories`  | integer         | How many count now                                               |
| `mandate_satisfied`    | boolean         | `counted` reaches `required`; `false` without a rule             |
| `signatories`          | list            | Ordered by the signatory's member id, **not by name or as sent** |

A signatory: `member_id`, `role`, `status` (a member status), `counts_towards_mandate` (`true` for `ACTIVE` and
`DORMANT` only), `member_number` (nullable) and `display_name` (nullable). **`display_name` and `member_number` are
both `null` when the reader may not view the signatory's own home branch**; the id, role and status are still shown.

`required_signatories` is 1 for `ANY_ONE`, 2 for `ANY_TWO` and 1 for `ALL`, and never under 2 for a `JOINT` member.

Refusals: 403 `forbidden`, 404 `resource_not_found`.

## `PUT /api/v1/members/{member_id}/signatories`

Replaces the rule and the whole set. Needs `member.capture`, checked in the selected context and then, with
`member.view`, at the home branch. The draft's author only, and only while it is a `DRAFT`. Takes an
`Idempotency-Key`. Answers 200 `{id, status, row_version}`; the member's version moves even when nothing changed.

| Field          | Required | Rule                                                                                    |
| -------------- | -------- | --------------------------------------------------------------------------------------- |
| `row_version`  | yes      | The member's, 0 or more                                                                 |
| `mandate_rule` | yes      | `ANY_ONE`, `ANY_TWO`, `ALL`                                                             |
| `signatories`  | yes      | 0 to 50 of `member_id` (required) and `role` (required, at most 60 characters, trimmed) |

A signatory is an `INDIVIDUAL` member of the same institution, of **any** status, a draft included. The set may be too
small for its rule, or empty: that is judged at submission. Someone kept with the same role keeps their row.

| Refusal                              | When, in this order after the draft's own checks                                                            |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| 422 `member.signatories_not_allowed` | The member is an `INDIVIDUAL`                                                                               |
| 422 `member.text_blank`              | A role of spaces only                                                                                       |
| 422 `member.signatory_repeated`      | One person twice, even with two roles                                                                       |
| 422 `member.signatory_not_eligible`  | An unknown id, another institution's, not an individual, or erased. **It does not say which person or why** |

The platform does not check that the caller may view the signatory's branch.

`member.mandate_rule_missing`, `member.signatory_not_active`, `member.signatories_insufficient` and
`member.entity_identifiers_missing` exist for submission and admission, and **no route answers them yet**.

## `GET /api/v1/members/{member_id}/mandates`

The members this person signs for: the reverse of the above. Needs `member.view`, target-aware. Paged (`page`,
`size`), by name and then id; no filter or sort.

An item: `member_id`, `member_type`, `status`, `member_number` (nullable), `display_name`, `mandate_rule` (nullable),
`role`.

Members of branches the reader may not view are neither listed nor counted. Refusals: 400 `invalid_parameter` (a bad
page, checked first), 403 `forbidden`, 404 `resource_not_found`.

`member.signatories_replace` on the `MEMBER` is the audit row of a save.

## `GET /api/v1/members/{member_id}/documents`

The current documents, by type and then age. Needs `member.view`, target-aware. Not paged: at most 22. `member_id`,
`row_version` (the member's) and `documents`:

| Field               | Type           | Note                                                                                           |
| ------------------- | -------------- | ---------------------------------------------------------------------------------------------- |
| `id`                | UUID           |                                                                                                |
| `document_type`     | string         | Below                                                                                          |
| `payment_reference` | string or null | **Also `null`, with no flag, unless the reader is the author or holds `member_document.view`** |
| `expires_on`        | date or null   |                                                                                                |
| `uploaded_at`       | instant        | ISO-8601                                                                                       |

There is no file name, content type, size or uploader. Refusals: 403 `forbidden`, 404 `resource_not_found`.

| `document_type`                                                                              | Current at once                      | Opened with                              |
| -------------------------------------------------------------------------------------------- | ------------------------------------ | ---------------------------------------- |
| `PHOTO`, `SIGNATURE`                                                                         | 1; a new one destroys the one before | `member.view`                            |
| `ID_SCAN`, `PROOF_OF_PAYMENT`, `REGISTRATION_CERTIFICATE`, `MANDATE`, `ADMISSION_PERMISSION` | 5 of each                            | `member.view` and `member_document.view` |
| `DEATH_RECORD`, `SIGNED_FORM`                                                                | Refused at upload for now            |                                          |

No type is limited to a kind of member. `ADMISSION_PERMISSION` is the permission that lets a group or company
join: the regulatory pack says whether submission asks for it, so the form offers it only to those two.

## `POST /api/v1/members/{member_id}/documents/{document_type}`

**The body is the file itself, not a multipart form.** The draft's author only, while it is a `DRAFT`, with
`member.capture` as on the other draft writes. Takes an `Idempotency-Key`. Answers 201
`{id, status, row_version, document_id}`, where `id` is the **member's**.

| Part                  | Rule                                                                                                 |
| --------------------- | ---------------------------------------------------------------------------------------------------- |
| Body                  | 1 byte to 5 MiB (5,242,880 bytes)                                                                    |
| `Content-Type`        | `image/jpeg`, `image/png` or `application/pdf`, and the file's first bytes must be of that type      |
| `row_version` (query) | Required. **The member's**, so uploads go one after another, each with the version the last answered |
| `expires_on` (query)  | Optional, `dd-MM-yyyy`. A past date is accepted                                                      |

A `payment_reference` cannot be sent here: set it afterwards with the `PATCH`. A retry with the same key must send the
same bytes, type and query. There is no malware scan.

| Refusal                                | When, in this order                                        |
| -------------------------------------- | ---------------------------------------------------------- |
| 413 `request_body_too_large`           | Over 5 MiB                                                 |
| 400 `missing_parameter`                | No `row_version`                                           |
| 400 `invalid_parameter`                | An unknown type in the path, or a bad `expires_on`         |
| 400 `validation_failed`                | A negative `row_version`                                   |
| The draft's own checks                 | As on the member's `PUT`                                   |
| 422 `member.document_type_not_allowed` | `DEATH_RECORD`, `SIGNED_FORM`                              |
| 422 `member.document_expiry_invalid`   | A year outside 1 to 9999                                   |
| 409 `member.document_limit_reached`    | A sixth of one type                                        |
| 422 `document_store.empty`             | No bytes                                                   |
| 422 `document_store.type_not_allowed`  | Another `Content-Type`                                     |
| 422 `document_store.content_mismatch`  | The bytes are of another type                              |
| 409 `data_keys.unavailable`            | The file cannot be protected                               |
| 503 `document_store.unavailable`       | The store is down or busy; `Retry-After` gives the seconds |

The draft is checked again once the file is stored, so `member.stale` and `member.not_draft` can also come last.

## `PATCH /api/v1/members/{member_id}/documents/{document_id}`

The same people and state as the upload. Body: `row_version` (required, the member's), `expires_on` and
`payment_reference` (at most 100 characters, `PROOF_OF_PAYMENT` only). **It sets both: one left out is cleared.**
Answers 200 with the upload's four fields.

After the draft's own checks: 404 `resource_not_found` (no such current document), 422
`member.document_expiry_invalid`, 422 `member.payment_reference_not_allowed`, 422 `member.payment_reference_invalid`
(blank, or with a control character).

An author whose list shows `payment_reference` always sees the real value, so sending it back is safe.

## `POST /api/v1/members/{member_id}/documents/{document_id}/remove`

The same people and state. Body `row_version`. The file is destroyed for good. Answers 200 with the same four fields;
404 `resource_not_found` when it is already gone.

## `GET /api/v1/members/{member_id}/documents/{document_id}/content`

The file, for a member of any status. Needs `member.view`, target-aware, and, for every type but `PHOTO` and
`SIGNATURE`, `member_document.view` at the home branch. **The author gets no exception: they cannot open the ID scan
they uploaded without it.** Each opening of such a type writes one audit row, `member.document_view`. 120 a minute.

Headers: `Content-Type` (the stored type), `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` and
`Content-Disposition: attachment`, **with no file name**.

| Refusal                               | When                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------- |
| 403 `forbidden`                       | The member is out of view, or `member_document.view` is missing (the detail names it) |
| 404 `resource_not_found`              | No such current document: replaced and removed files cannot be opened                 |
| 409 `document_store.integrity_failed` | The stored file fails its check                                                       |
| 409 `data_keys.unavailable`           |                                                                                       |
| 503 `document_store.unavailable`      | With `Retry-After`                                                                    |
| 429 `rate_limit_exceeded`             |                                                                                       |

A write's `Idempotency-Key` is optional and a UUID; for an upload the same bytes, type and query are the same request.
The audit rows are `member.document_upload`, `member.document_update`, `member.document_remove` and, for every opening of
anything but a photo or a signature, `member.document_view`.

## `GET /api/v1/members/{member_id}/consents`

Needs `member.view`, target-aware. `member_id`, `current` and `history`.

- `current`: the newest entry for each purpose **and channel**, by purpose and then channel, all channels (`null`)
  last. Marketing may therefore have three rows. Entries with `granted: false` are included.
- `history`: a standard page (`items`, `page`) of every entry, newest first, under `page` and `size`.

An entry: `id`, `purpose`, `channel` (nullable), `granted`, `method`, `wording_version`, `recorded_at` (ISO-8601) and
`recorded_by` (a UUID, no name).

**`current` does not resolve overlaps.** A marketing entry with no channel covers every channel, and the newest of it
and the channel's own entry decides. No entry at all means no consent.

Refusals: 403 `forbidden`, 404 `resource_not_found`, 400 `invalid_parameter` (a bad page, checked after the member).

## `POST /api/v1/members/{member_id}/consents`

Appends an entry; nothing is edited or removed. Needs `member_consent.record`, checked in the selected context and
then, with `member.view`, at the home branch. Anyone who holds it, for a member of any status. Takes an
`Idempotency-Key`, and no `row_version`. Answers 201 `{id}`.

| Field             | Required | Rule                                                                           |
| ----------------- | -------- | ------------------------------------------------------------------------------ |
| `purpose`         | yes      | `PROCESSING`, `MARKETING`, `CREDIT_BUREAU`                                     |
| `channel`         | no       | `SMS`, `EMAIL`; `MARKETING` only. Left out, it covers every channel            |
| `granted`         | yes      | `false` is a refusal or a withdrawal                                           |
| `method`          | yes      | `SIGNED_FORM`, `IN_PERSON`, `SMS`                                              |
| `wording_version` | yes      | 1 to 40 of letters, digits, `.`, `_` and `-`; free text, there is no catalogue |

**A withdrawal of a consent in force also opens a data-subject request** of kind `CONSENT_WITHDRAWAL`, which the
answer does not mention. A refusal of what was never granted opens none. The same entry sent again with a new key is a
second entry.

| Refusal                                   | When                                          |
| ----------------------------------------- | --------------------------------------------- |
| 403 `forbidden`, 404 `resource_not_found` | As on the other member writes                 |
| 409 `member.erased`                       | The member's data was erased                  |
| 422 `member.consent_channel_not_allowed`  | A channel on a purpose other than `MARKETING` |
| 422 `member.consent_wording_invalid`      | Another character in `wording_version`        |

`member.consent_record` on the `MEMBER` is the audit row of an entry; the change log holds none.

## Data-subject requests: `/api/v1/data-subject-requests`

A member's request about their data, and its deadline. **Every route is checked tenant-wide**: a branch grant opens
nothing. `OPEN` becomes `COMPLETED` or `REFUSED`, and both are final. Every write takes an `Idempotency-Key`, none
takes a `row_version`, and each answers `{id, status, row_version}`, where `id` is the request's.

| Route                                  | Needs                                                        |
| -------------------------------------- | ------------------------------------------------------------ |
| `GET` `/`, `/expired-records`, `/{id}` | `data_subject_request.view`                                  |
| `POST /`, `/{id}/complete`, `/refuse`  | `data_subject_request.manage` and its view                   |
| `GET /{id}/export`                     | `data_subject_request.manage` and its view                   |
| `POST /{id}/approve-erasure`           | `data_subject_request.approve` and its view; a second person |

None of them needs `member.view`.

### `GET /data-subject-requests` and `GET /data-subject-requests/{request_id}`

The list is paged, by `due_on` (none last) and then id. Query: `status` (`OPEN`, `COMPLETED`, `REFUSED`), `overdue`
(`false` by default; `true` keeps open requests whose `due_on` is before the business date), `page`, `size`. **There
is no filter by member or kind.** `overdue=true` with a closed status is an empty page.

| Field            | Type            | Note                                                                                              |
| ---------------- | --------------- | ------------------------------------------------------------------------------------------------- |
| `id`             | UUID            |                                                                                                   |
| `member_id`      | UUID            | No name and no number                                                                             |
| `kind`           | string          | `ACCESS`, `RECTIFICATION`, `ERASURE`, `OBJECTION`, `CONSENT_WITHDRAWAL`                           |
| `status`         | string          |                                                                                                   |
| `received_on`    | date            |                                                                                                   |
| `due_on`         | date or null    | `null` on a `CONSENT_WITHDRAWAL` when the pack states no period                                   |
| `overdue`        | boolean         |                                                                                                   |
| `outcome_code`   | string or null  | `FULFILLED`, `PARTLY_FULFILLED`, `NO_ACTION_NEEDED`, `ERASED`                                     |
| `refusal_reason` | string or null  | `"[erased]"` after an erasure                                                                     |
| `recorded_by`    | UUID            | No name                                                                                           |
| `completed_by`   | UUID or null    | No name                                                                                           |
| `completed_at`   | instant or null | ISO-8601                                                                                          |
| `subject`        | object or null  | `member_number` (nullable), `display_name`, `status`. **Only in the single read of an `ERASURE`** |

Refusals: 400 `invalid_parameter`, 403 `forbidden`, 404 `resource_not_found` (the single read), and 409
`member.business_date_missing` on **both**, since `overdue` needs the date.

### `POST /data-subject-requests`

| Field         | Required | Rule                                                                                                          |
| ------------- | -------- | ------------------------------------------------------------------------------------------------------------- |
| `member_id`   | yes      |                                                                                                               |
| `kind`        | yes      | `ACCESS`, `RECTIFICATION`, `ERASURE`, `OBJECTION`                                                             |
| `received_on` | no       | The business date when left out; never after it                                                               |
| `due_on`      | depends  | **Required when the pack states no response period; otherwise left out, or equal to the date the pack gives** |

Answers 201. Several open requests of one kind for one member are accepted. No read says beforehand whether the pack
states the period (no seeded version does), so the refusal is how a client learns it.

| Refusal                                         | When, in this order                                                           |
| ----------------------------------------------- | ----------------------------------------------------------------------------- |
| 422 `data_subject_request.kind_not_allowed`     | `CONSENT_WITHDRAWAL`, which the platform opens itself                         |
| 404 `resource_not_found`                        | An unknown member                                                             |
| 409 `member.erased`                             |                                                                               |
| 409 `member.business_date_missing`              |                                                                               |
| 422 `data_subject_request.received_on_invalid`  | After the business date                                                       |
| 422 `data_subject_request.due_date_set_by_pack` | A `due_on` other than the pack's                                              |
| 422 `data_subject_request.due_date_required`    | None sent, and the pack states no period                                      |
| 422 `data_subject_request.due_date_invalid`     | Before `received_on`                                                          |
| 409 `regulatory.…`                              | The pack cannot be read; a missing binding or parameter counts as "no period" |

### `POST /data-subject-requests/{request_id}/complete`

Body `outcome_code` (required). Anyone with the code, the recorder included. Every kind but `ERASURE`,
`CONSENT_WITHDRAWAL` included. Refusals: 404 `resource_not_found`, 409 `data_subject_request.not_open`, and **409**
`data_subject_request.wrong_kind` for an `ERASURE` request or the outcome `ERASED`.

### `POST /data-subject-requests/{request_id}/refuse`

Body `reason` (required, at most 500 characters). Every kind, `ERASURE` included. Refusals, in order: 422
`data_subject_request.reason_invalid` (blank once trimmed), 404 `resource_not_found`, 409
`data_subject_request.not_open`.

### `GET /data-subject-requests/{request_id}/export`

Everything held about the member, for an open `ACCESS` request. JSON, with
`Content-Disposition: attachment; filename="data-export-<request_id>.json"`. It does **not** complete the request.
Each export is audited. One person has 5 a minute. Refusals, in order: 404 `resource_not_found`, 409
`data_subject_request.wrong_kind`, 409 `data_subject_request.not_open`, 409 `member.erased`; also 409
`data_keys.unavailable` and 429 `rate_limit_exceeded`.

| Key                            | Fields of each                                                                                                                                                                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `member`                       | One object: `id`, `member_number`, `member_type`, `status`, `status_reason`, `home_branch_id`, `display_name`, `preferred_language`, `mandate_rule`, `admitted_on`, `exited_on`, `created_at`, `person`                                     |
| `identifiers`                  | `identifier_type`, `value` (**whole, not masked**), `verification_status`, `expires_on`, `recorded_at`, `ended_at`                                                                                                                          |
| `verifications`                | `identifier_type`, `source`, `outcome`, `document_seen`, `external_reference`, `fallback_reason`, `verified_at`                                                                                                                             |
| `addresses`                    | `address` (as on the member), `recorded_at`, `ended_at`                                                                                                                                                                                     |
| `related_parties`              | `relation_kind`, `full_name`, `relationship`, `contact`, `allocation_percent`, `date_of_birth`, `guardian_name`, `guardian_contact`, `identification_type`, `identification_number`, `recorded_at`, `ended_at`; contacts and numbers masked |
| `employments`                  | `employer_id`, `employer_code`, `employer_name`, `payroll_number`, `from_date`, `to_date`, `recorded_at`, `ended_at`                                                                                                                        |
| `documents`                    | `document_type`, `status` (`CURRENT`, `SUPERSEDED`, `REMOVED`), `payment_reference`, `expires_on`, `recorded_at`, `ended_at`; **not the files**                                                                                             |
| `signatories`, `signatory_for` | `member_id`, `role`, `recorded_at`, `ended_at`                                                                                                                                                                                              |
| `status_history`               | `transition`, `status_from`, `status_to`, `changed_at`                                                                                                                                                                                      |
| `consents`                     | As in the consent read                                                                                                                                                                                                                      |
| `requests`                     | As in the request list                                                                                                                                                                                                                      |

Ended records are included: a replaced identifier is there with its `ended_at`.

### `POST /data-subject-requests/{request_id}/approve-erasure`

Erases the member's data **at once and for good**. Body `confirmation` (required, at most 400 characters): the
**member number** exactly, or, for somebody with no number, the **display name**, case ignored. The single read's
`subject` holds both.

| Refusal                                          | When, in this order                                                     |
| ------------------------------------------------ | ----------------------------------------------------------------------- |
| 404 `resource_not_found`                         |                                                                         |
| 409 `data_subject_request.not_open`              |                                                                         |
| 409 `data_subject_request.wrong_kind`            | Not an `ERASURE`                                                        |
| 403 `data_subject_request.approver_is_requester` | The person who recorded the request                                     |
| 409 `member.erasure_already_erased`              |                                                                         |
| 409 `member.erasure_current_member`              | `ACTIVE`, `DORMANT`, `SUSPENDED` or `EXITING`                           |
| 409 `member.erasure_application_in_progress`     | `SUBMITTED`, `UNDER_REVIEW` or `APPROVED`                               |
| 409 `member.erasure_retention_not_configured`    | `EXITED`, and the setting `member_exited_retention_years` is not stored |
| 409 `member.erasure_retention_not_elapsed`       | `EXITED`, and the period has not passed                                 |
| 422 `member.erasure_confirmation_mismatch`       | The text does not match                                                 |

A `DRAFT`, `REJECTED` or `WITHDRAWN` application can be erased at once. The erasure:

- replaces the names with `"[erased]"`, ends identifiers, addresses, related parties and employments, and destroys the
  files. The member's status and number stay;
- **ends the person's place as a signatory of other members**, which can leave their mandate unsatisfied;
- completes the request with `ERASED`, and closes the member's **other open requests** as `NO_ACTION_NEEDED`.

The new tenant setting `member_exited_retention_years` is a whole number, 7 to 100, with no default (group members).

### `GET /data-subject-requests/expired-records`

Records whose retention has passed, a page by member id: `member_id`, `member_status`, `closed_on`. No name or number.
`REJECTED` and `WITHDRAWN` applications a year after closing, and `EXITED` members past
`member_exited_retention_years` (none until it is set). Erased ones are left out. Nothing is erased by itself: each
needs a request and an approval. Refusals: 400 `invalid_parameter`, 403 `forbidden`, 409
`member.business_date_missing`.

## What changed at `69e98b8` for the routes above

- **An imported member's identifiers** (`POST .../identifiers/{identifier_id}/verifications`): from `ACTIVE`, `DORMANT` or
  `SUSPENDED`, else 409 `member.verification_not_open`. Not by who uploaded or approved the import while
  `require_maker_checker_for_member_import_verification` is on: 403 `member.verifier_is_maker`. A number already verified is 409
  `member.identifier_already_verified`. Everybody else's rules are unchanged.
- **Approving an imported member's KYC review** needs every provable number verified: 422 `member.identifier_not_verified`, with the
  identifier's type as the violation's field.
- **Approving a change** that adds a provable number to an imported member verifies it, so it has the same importer rule.
- **Consents** carry `given_on` (`dd-MM-yyyy`, or `null`): the date on the paper form, stated by an import only.
- **Transitions** add `IMPORT_ACTIVE`, `IMPORT_DORMANT` and `IMPORT_EXITED`, each from `DRAFT`.
- **The data export** also holds the member's status requests, exits and acknowledgements.
- **Message event** `member.deceased.nominee`, sent to each nominee when a deceased member's exit is completed. Its `member_name`
  is the member who died.
- **Settings:** `member_exit_signed_request_required` (default off, changed like any other), and six switches in `Approvals`, on
  unless stored `false`: `require_maker_checker_for_member_status`, `..._member_exit_completion`, `..._member_exit_cancellation`,
  `..._member_import`, `..._member_import_verification` and `..._guarantor_forms`. One is turned on at once and turned off
  only by a request. Six more follow the same rule: `..._bylaws`, `..._employers`, `..._identity_verification` (checking an
  applicant's numbers, and completing the checks), `..._member_applications` (return, reject, approve, admit), `..._member_changes`
  and `..._kyc_reviews`. A change its proposer approves that adds a number a document proves needs `..._identity_verification` off too
  (403 `member.verifier_is_maker`). Erasure has no switch.
- **Which checks are on:** `GET /tenant/maker-checker-switches` answers `{switches: [{setting, second_person_required}]}` to every
  active member. An open exit has `maker_ids`: who recorded it, stated its resolution or added its evidence.
- **Permissions:** `member_status.change` (medium), `member_status.approve`, `member_exit.approve`, `member.import` and
  `member.import_approve` (high), each with `member.view`; `maker_checker_switch.disable` (high) with `settings.view`.

## Requests to turn a second-person check off

`/api/v1/tenant/maker-checker-switch-requests` (platform ADR 0066, `MakerCheckerSwitchController`). For every
`require_maker_checker_for_*` setting. The three older ones (user invitations, branch creation, period close) joined them in platform
#834, and `..._share_reversals`, once an ordinary one that was off by default, in platform `V112`. All are on unless stored `false`, but period close: on only for a stored `true`.

| Route                         | Body                | Permission                                 |
| ----------------------------- | ------------------- | ------------------------------------------ |
| `GET ?status&page&size`       |                     | `settings.view`, newest first              |
| `GET /{request_id}`           |                     | `settings.view`, 404 for an unknown one    |
| `POST` (201)                  | `setting`, `reason` | `maker_checker_switch.disable` tenant-wide |
| `POST /{request_id}/approve`  |                     | the same, not who asked                    |
| `POST /{request_id}/reject`   | `reason`            | the same, not who asked                    |
| `POST /{request_id}/withdraw` |                     | the same, only who asked                   |

- **A request:** `id`, `setting` (the key), `status` (`PENDING`, `APPROVED`, `REJECTED`, `WITHDRAWN`), `request_reason`, `requested_by`,
  `requested_at`, `decided_by`, `decided_at`, `decision_reason`. There is no `row_version`.
- **A reason** has 1 to 500 characters: 422 `invalid_operation`.
- **Order of a decision:** the permission, 404, `lifecycle.maker_checker_switch_request_not_pending` (409), who may
  (`..._self_decision` or `..._not_requester`, 403), then for an approval `..._request_stale` (409, who asked no longer holds the
  permission) and `..._already_off` (409).
- **Asking** is refused with `lifecycle.not_a_maker_checker_switch` (422), `lifecycle.maker_checker_switch_already_off` (409) or
  `..._request_pending` (409: one waits for each switch).
- **`PUT /tenant/settings/{key}`** with `false` on one that is on is 409 `lifecycle.maker_checker_switch_needs_approval`, and so is
  `DELETE` where the default is off (period close). `true`, and any other `DELETE`, apply at once under `settings.update`.

## Suspend, lift and reactivate

`/api/v1/members/{member_id}/status-requests` and `/api/v1/member-status-requests` (platform #547, `MemberStatusController`,
`MemberStatusQueueController`). Always a request and a decision: the member does not change until it is approved.

| Route                         | Body                            | Permission, at the home branch                        |
| ----------------------------- | ------------------------------- | ----------------------------------------------------- |
| `GET ?page&size`              |                                 | `member.view` (target-aware), newest first            |
| `POST` (201)                  | `kind`, `reason`, `row_version` | `member_status.change`; the **member's** version      |
| `POST /{request_id}/approve`  | `row_version`                   | `member_status.approve`; the **request's** version    |
| `POST /{request_id}/reject`   | `row_version`, `reason`         | `member_status.approve`                               |
| `POST /{request_id}/withdraw` | `row_version`                   | `member_status.change`, only who asked                |
| `GET /member-status-requests` | `?status&kind&page&size`        | `member.view` (target-aware), one state, oldest first |

- **Kinds:** `SUSPEND` from `ACTIVE`, `LIFT` from `SUSPENDED`, `REACTIVATE` from `DORMANT`. Any other state is 409
  `member.status_request_not_allowed`, when asking and when approving.
- **States:** `PENDING` (the queue's default), `APPROVED`, `REJECTED`, `WITHDRAWN`. One waits for each member: 409
  `member.status_request_pending`.
- **Who decides:** not who asked (403 `member.status_checker_is_requester`), unless `require_maker_checker_for_member_status` is
  `false`. Only who asked withdraws (403 `member.status_request_not_requester`).
- **Order of a decision:** the member, the request (404), `member.status_request_not_pending`, `member.status_request_stale`, then who
  may.
- **A row** has `id`, `member_id`, `kind`, `status`, `reason`, `requested_by`, `requested_at`, `decided_by`, `decided_at`,
  `decision_reason` and `row_version`. A row of the queue has `member_number`, `display_name` and `member_status` instead of the
  reasons and the decision. A mutation answers `id`, `member_id`, `status` and `row_version`.
- **A reason** has 1 to 500 characters. Approving a suspension sends `member.suspended`, which does not say why. The other two send
  nothing.

## Exits

`/api/v1/members/{member_id}/exits` (platform #548, ADR 0062 D10, `MemberExitController`). A member is `EXITING` from the moment an exit is
recorded, and what they were before, or `EXITED`, once it is over.

| Route                                                | Body                                                               | Permission, at the home branch                   |
| ---------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------ |
| `GET ?page&size`                                     |                                                                    | `member.view` (target-aware), newest first       |
| `POST` (201)                                         | `kind`, `notice_given_on?`, `resolution_reference?`, `row_version` | `member_status.change`; the **member's** version |
| `POST /{exit_id}/resolution`                         | `resolution_reference`, `row_version`                              | `member_status.change`; the **exit's**, as below |
| `POST /{exit_id}/documents/{type}?row_version` (201) | the file: JPEG, PNG or PDF, at most 5 MiB                          | `member_status.change`                           |
| `POST /{exit_id}/withdraw`                           | `reason`, `row_version`                                            | `member_status.change`                           |
| `POST /{exit_id}/withdrawal/approve`, `/reject`      | `row_version`, and `reason` to reject                              | `member_exit.approve`                            |
| `POST /{exit_id}/withdrawal/cancel`                  | `row_version`                                                      | `member_status.change`, only who asked           |

- **Kinds:** `VOLUNTARY`, `DECEASED` (individuals only: 422 `member.exit_kind_not_allowed`) and `EXPELLED`, from `ACTIVE`, `DORMANT` or
  `SUSPENDED` (409 `member.exit_not_allowed`), while no status change waits (409 `member.status_request_pending`).
- **Dates** (`dd-MM-yyyy`): a voluntary exit's `notice_given_on` is from admission to the business date, which is the default, and it takes
  effect `exit_notice_days` of the by-laws later. The others take effect at once. 422 `member.exit_notice_date_invalid`; 409
  `member.business_date_missing`, `member.bylaw_version_missing` or `member.bylaw_parameter_missing`.
- **Evidence:** `SIGNED_FORM` for a voluntary exit (needed only where `member_exit_signed_request_required` is on), `DEATH_RECORD` for a
  death, and `resolution_reference` (at most 100 characters) for an expulsion. Another kind's is 422 `member.exit_evidence_not_allowed`. A
  new file destroys the one before.
- **Withdrawing** before `effective_on` ends the exit at once. From that day it stays `REQUESTED`, with `withdrawal` set, until somebody else
  approves (403 `member.exit_checker_is_requester`, unless `require_maker_checker_for_member_exit_cancellation` is `false`). 409
  `member.exit_withdrawal_pending` or `_not_pending`; 403 `member.exit_withdrawal_not_requester`.
- **Every act** on a closed exit is 409 `member.exit_not_pending`, and on an older version 409 `member.exit_stale`.
- **A row** has `id`, `member_id`, `kind`, `status` (`REQUESTED`, `WITHDRAWN`, `COMPLETED`), `notice_given_on`, `effective_on`,
  `days_remaining` (`null` once closed), `previous_status`, `death_record_document_id`, `signed_form_document_id`, `resolution_reference`,
  `missing_evidence` (`DEATH_RECORD`, `SIGNED_FORM`, `RESOLUTION_REFERENCE`), `clearance` (`product`, `reasons`), `ready_to_complete`,
  `nominees_to_call` (`related_party_id`, `full_name`, `contact`), `withdrawal` (`requested_by`, `requested_at`, `reason`),
  `dropped_cancellations` (the same with `outcome` `REJECTED` or `TAKEN_BACK`, `decided_by`, `decided_at`, `rejection_reason`; at most 10),
  `requested_by`, `requested_at`, `decided_by`, `decided_at` and `row_version`. A mutation answers `id`, `member_id`, `status` and
  `row_version`, and an upload `document_id` too.

### Completing an exit, and the queue

- **`POST /api/v1/members/{member_id}/exits/{exit_id}/complete`** (`member_exit.approve` at the home branch; `row_version`, the exit's). It is
  refused in this order: 403 `member.exit_checker_is_requester` (who recorded the exit, stated its resolution or added its evidence, unless
  `require_maker_checker_for_member_exit_completion` is `false`), then 409 `member.business_date_missing`, `member.exit_notice_not_ended`,
  `member.exit_withdrawal_pending`, `member.status_request_pending`, `member.change_pending`, `member.exit_evidence_missing` and
  `member.exit_not_cleared`. `ready_to_complete` is true when none of the 409s would be answered.
- The member is then `EXITED`: their identity numbers and employments end, an open KYC review is cancelled, and the nominees of a member who
  died are asked to contact the office. `nominees_to_call` names those no message can reach, with their `contact` for a holder of
  `member_exit.approve` only.
- **`GET /api/v1/member-exits?status&kind&withdrawal_pending&page&size`** (`member.view`, target-aware): exits in one status, `REQUESTED` when
  omitted, the first to take effect first. A row has `id`, `member_id`, `member_number`, `display_name`, `member_status`, `kind`, `status`,
  `effective_on`, `days_remaining`, `withdrawal_pending`, `requested_by`, `requested_at` and `row_version`.

## Imports from an older system (`/api/v1/member-imports`)

Platform #549. A file names members of any branch, so everything here is checked tenant-wide, with `member.view`. Every read
takes `member.import` or `member.import_approve`.

| Route                   | Body                                      | Permission                       |
| ----------------------- | ----------------------------------------- | -------------------------------- |
| `POST` (201)            | the file itself, `Content-Type: text/csv` | `member.import`                  |
| `GET ?status&page&size` |                                           | either; newest first             |
| `GET /template`         |                                           | either; CSV                      |
| `GET /{id}`             |                                           | either                           |
| `GET /{id}/report`      |                                           | either; CSV                      |
| `POST /{id}/withdraw`   | `row_version`                             | `member.import`, only the author |
| `POST /{id}/approve`    | `row_version`                             | `member.import_approve`          |
| `POST /{id}/reject`     | `row_version`, `reason` (at most 500)     | `member.import_approve`          |

- **The file** is UTF-8 CSV of at most 5 MiB, 2,000 members and 20,000 lines. Each line's first cell is its kind (`MEMBER`,
  `IDENTIFIER`, `ADDRESS`, `RELATED_PARTY`, `EMPLOYMENT`, `SIGNATORY`), its second the older system's member number, a whole
  number. A line that starts with `#` is a note. `GET /template` has one note for each kind, naming its columns.
- **Upload** is refused 409 `member.business_date_missing`, 422 `document_store.empty` or `document_store.content_mismatch`, 503
  `document_store.unavailable`, 413 `request_body_too_large`, and 409 `member.import_already_open`: one import is open
  (`VALIDATING`, `PENDING` or `APPROVED`) at a time.
- **Statuses:** `VALIDATING` until the check is done, after the answer; then `INVALID` (closed, and the file destroyed) or `PENDING`.
  `APPROVED` waits to be applied, all or nothing, then `APPLIED` or `FAILED`. `REJECTED` and `WITHDRAWN` destroy the file.
- **A row** has `id`, `status`, `row_count`, `member_count`, `error_count`, `warning_count`, `flagged_count` (members with a warning, who
  need a KYC review once added), `proposed_by`, `proposed_at`, `decided_by`, `decided_at`, `decision_reason`, `applied_at`,
  `failure_code` and `row_version`. The detail is `batch` (a row), `highest_legacy_number` and `next_member_number`. A mutation
  answers `id`, `status` and `row_version`.
- **The report** is `line,severity,code,column`, at most 5,000 findings, the errors first, with nothing of the file in it. Line 0 is
  the file itself. It is 409 `member.import_not_validated` while the status is `VALIDATING`. The codes are the platform's
  `ImportCode`, in lower case.
- **An act** is refused in this order: 409 `member.import_not_open` (approve and reject start from `PENDING`, withdraw from any open
  status), 409 `member.import_stale`, then 403 `member.import_checker_is_author` (unless `require_maker_checker_for_member_import` is
  `false`) or `member.import_not_author`. Before an approved file is applied it is checked again, and one that no longer passes is
  `FAILED` with `failure_code` `validation_failed` and a new report.

## Whether a member may guarantee

`GET /api/v1/members/{member_id}/guarantor-eligibility` (platform #550; `member.view`, target-aware) answers `member_id`, `eligible` and
`reasons`: the restrictions of the member's standing, `NOT_INDIVIDUAL`, or a product's own code. It says nothing of an amount. The
requests for a member's agreement to guarantee (`/acknowledgements`) aren't shown until loans are built (owner decision, 2026-12-26).

## What changed at `b3ff124`

- **By-laws** (`/api/v1/tenant/bylaws`) may also state `minimum_share_capital` (money), `share_buildup_months` (0 to 120),
  `dividend_basis`, `dividend_eligibility`, `dividend_deducts_share_arrears` (a boolean) and `dividend_default_payout_route`. Each is
  left out until the society decides it. **A proposal replaces the whole version**, so one that leaves out a by-law drops it: the form
  opens on the approved version's values and states each of the ten.
- **The import file's** `MEMBER` line ends with an optional `exit_reason` (`VOLUNTARY`, `DECEASED`, `EXPELLED`), for a member who left:
  else `exit_reason_not_allowed`, and `not_for_member_type` for a death that isn't a person's.
- **The data export** also has `holdings`, the member's accounts with every entry (`kind`, `account_number`, `opened_on`, `closed_on`,
  `currency_code`, `balance`, `entries`, `notes`), and `member.imported_exit_reason`.
- **An exit** waits for the member's shares: `clearance` names the product `shares` with `shares_not_transferred`,
  `share_request_pending` or `share_opening_pending`.
- **A standing** may name `SHARE_BUILDUP_OVERDUE`: the member has paid less for their shares than is due.
- **Message events** `member.shares.overdue`, and `member.contact.changed` (SMS alone, since `V88`), which this document had left out.
- **People:** a read of a record that names staff by id also has `people`, a list of `{id, display_name}` for each of them. Somebody who
  isn't a member of the institution (the platform's staff, the system) is left out, and a write's answer has `null`. Accounting's
  records do the same.
- **`GET /auth/me`** answers `organisation.country_code`, the country a phone number without a `+` is read in.
- **A member's record** also has `erased_at`, `pending_status_request_id`, `open_exit_id` and `import_batch_id`; a row has `erased_at`, and
  the list leaves erased members out unless `include_erased=true`.
- **Documents** say `payment_reference_withheld`, `content_type`, `size_bytes`, `uploaded_by` and `may_open`.
- **Data requests** name the member (`member_number`, `display_name`), and `GET /data-subject-requests/response-period` gives the days to
  answer (`response_days`, or `null`), under `data_subject_request.manage`.
- **Consents** have `current_wordings`, by purpose, from the settings `member_consent_wording_processing`, `..._marketing` and
  `..._credit_bureau`.
- **`GET /tenant/employers/capture-options`** (paged, `q`) lists the active employers' id, code and name under `member.capture`.
