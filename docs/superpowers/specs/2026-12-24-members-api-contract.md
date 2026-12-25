# Members: API contract

What the platform answers on the member routes the frontend uses, read from its source at `647a9e9`
(`MemberController`, `MemberQueryService`, `MemberApiDtos.kt`; ADR 0062). Each chunk adds the routes it uses.
Where the platform falls short, `docs/backend-member-gaps.md` has the entry.

A member is a member of the society. A staff user's access to a tenant is a **membership**
(`membership.view`), and no member code gives or needs one.

## `GET /api/v1/members`

One page of members, by name (case ignored) and then id. Needs `member.view`, **target-aware**: a tenant-wide
grant reads every branch, and a branch grant reads its own ACTIVE branches, whichever branch is selected.

| Query       | Meaning                                                                       |
| ----------- | ----------------------------------------------------------------------------- |
| `branch_id` | One home branch. A UUID.                                                      |
| `status`    | One status. **Left out, drafts and refused applications are listed as well.** |
| `page`      | From 0.                                                                       |
| `size`      | 1 to 100, 25 by default.                                                      |

There is no name filter: a name is personal data, so it travels in the body of `POST /members/search`. There
is no type filter and no sorting (MG-5).

Statuses: `DRAFT`, `SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `ACTIVE`, `DORMANT`, `SUSPENDED`, `EXITING`,
`EXITED`, `REJECTED`, `WITHDRAWN`. The Register offers `ACTIVE`, `DORMANT`, `SUSPENDED`, `EXITING` and `EXITED`,
always one at a time.

An item:

| Field            | Type           | Note                                              |
| ---------------- | -------------- | ------------------------------------------------- |
| `id`             | UUID           |                                                   |
| `member_number`  | string or null | Issued at admission                               |
| `member_type`    | string         | `INDIVIDUAL`, `JOINT`, `GROUP`, `CORPORATE`       |
| `status`         | string         |                                                   |
| `home_branch_id` | UUID           | The name is looked up in the branch index (MG-10) |
| `display_name`   | string         |                                                   |
| `row_version`    | integer        |                                                   |

| Refusal                 | When                                                                         |
| ----------------------- | ---------------------------------------------------------------------------- |
| 400 `invalid_parameter` | A `branch_id` that is not a UUID, an unknown `status`, a bad page or size    |
| 403 `forbidden`         | `member.view` is held nowhere                                                |
| 403 `forbidden`         | A branch-scoped reader names a branch it may not view, unknown ones included |

A tenant-wide reader who names an unknown branch gets an empty page.

## `POST /api/v1/members/search`

A read sent as a `POST`, so that a name or an identity number is never in a URL. No `Idempotency-Key`: the platform
keeps no record of it. Needs `member.view`, target-aware as the list is. The body names **exactly one** criterion:

| Field           | Meaning                                                                               |
| --------------- | ------------------------------------------------------------------------------------- |
| `member_number` | The whole number, at most 100 characters                                              |
| `name`          | Any part of a name, case ignored: 3 to 200 characters after trimming                  |
| `identifier`    | `identifier_type` and the whole `value` (at most 254), written in any form it accepts |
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

## `POST /api/v1/members`

Starts an application: a `DRAFT` whose author is the caller. Needs `member.capture`, checked **twice** (BG-03): by the
route in the selected context, and by the service, with `member.view`, at the home branch. Takes an
`Idempotency-Key`. Answers 201 `{id, status, row_version}` and nothing else.

| Field                | Required | Rule                                                                                                                            |
| -------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `member_type`        | yes      | Only `INDIVIDUAL` is accepted so far                                                                                            |
| `home_branch_id`     | yes      | An ACTIVE branch                                                                                                                |
| `preferred_language` | no       | Two lower-case letters; `en` when left out. Any other must be one the pack supports                                             |
| `person`             | yes      | As it is read; `first_name` and `last_name` required, each text at most 100 characters                                          |
| `addresses`          | no       | At most one of each type; `line1` (200) and `country_code` required, `line2` 200, `locality` and `region` 100, `postal_code` 20 |

An optional text that is blank is refused: leave it out. A date of birth may be today, never later.

Refusals, in the order the platform checks:

| Refusal                                | When                                                                                                                                                     |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 403 `forbidden`                        | The code or its view is missing, in the selected context or at the branch                                                                                |
| 400 `validation_failed`                | The body breaks a rule above; no field is named                                                                                                          |
| 422 `member.member_type_not_supported` | Any other type                                                                                                                                           |
| 422 `member.home_branch_not_active`    | The branch is not ACTIVE, or not the institution's                                                                                                       |
| 422 `member.duplicate_address_type`    | Two addresses of one type                                                                                                                                |
| 422 `member.display_name_too_long`     | The names joined pass 200 characters                                                                                                                     |
| 409 `member.business_date_missing`     | A language other than `en`, and no business date to read the pack at                                                                                     |
| 409 `regulatory.…`                     | A language other than `en`, and the pack cannot be read: `binding_missing`, `pack_version_missing`, `parameter_missing`, `pack_version_content_mismatch` |
| 422 `member.language_not_supported`    | The pack does not have the language                                                                                                                      |
| 409 `data_keys.unavailable`            | A date of birth cannot be protected                                                                                                                      |

## `PUT /api/v1/members/{member_id}`

Replaces a draft: the same body without `member_type`, and with `row_version`, the version it was read at. **What is
left out is cleared**, so each of the two forms sends back the half it does not show. A change of home branch needs
the code at both branches. Answers `{id, status, row_version}`.

Checked first, before the refusals above:

| Refusal                  | When                                                                           |
| ------------------------ | ------------------------------------------------------------------------------ |
| 403 `forbidden`          | `member.capture` or its view is held nowhere, or the draft is another branch's |
| 404 `resource_not_found` | A tenant-wide holder names an unknown member                                   |
| 403 `member.not_author`  | Somebody else started it                                                       |
| 409 `member.not_draft`   | It is no longer a draft                                                        |
| 409 `member.stale`       | It changed since it was read                                                   |

The read does not say who the author is (MG-2). `masked: false` on the draft's identifiers does.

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

| Refusal                                    | When                                                                            |
| ------------------------------------------ | ------------------------------------------------------------------------------- |
| 422 `member.identifier_type_repeated`      | Two of one type                                                                 |
| 422 `member.identifier_type_not_allowed`   | A registration number for an individual                                         |
| 422 `member.identifier_expiry_not_allowed` | An expiry date on anything but a national ID or a passport                      |
| 422 `member.identifier_invalid`            | A value that can't be one of its type. Only the platform's text says which type |
| 409 `data_keys.unavailable`                | The values cannot be protected                                                  |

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

## Refusals of the three record reads

| Refusal                     | When                                                                                                     |
| --------------------------- | -------------------------------------------------------------------------------------------------------- |
| 400 `invalid_parameter`     | The id is not a UUID                                                                                     |
| 403 `forbidden`             | `member.view` is held nowhere; or, for a branch-scoped reader, the member is another branch's or unknown |
| 404 `resource_not_found`    | A tenant-wide reader names an unknown member                                                             |
| 409 `data_keys.unavailable` | A protected value cannot be opened                                                                       |

## Message templates: `/api/v1/tenant/notification-templates`

`GET` lists the texts of the messages to applicants and members, the institution's own first, then the platform's 46,
each half by event, channel and language. Needs `notification_template.view` tenant-wide. Filters `event_code`,
`channel` (`SMS`, `EMAIL`) and `language`, with `page` and `size` (25). There is no read of one: all three filters
together return at most the institution's text and the platform's.

- `id`, `event_code`, `channel`, `language`, `subject` (null for an SMS), `body`, `active`, `scope` (`PLATFORM`,
  `TENANT`), `updated_at`, `row_version`.

`PUT /{event_code}/{channel}/{language}` creates or replaces the institution's text and answers it. Needs
`notification_template.manage` tenant-wide, takes an `Idempotency-Key`, and **checks no version** (MG-9).

- `subject` (200, an email's only and required there), `body` (4,000; an SMS 480) and `active`. An inactive text is kept
  and the platform's is sent. The same content again changes nothing.
- A text holds `{placeholder}` names of its event only. No route lists them: `modules/administration/message-templates/message-catalogue.ts`
  copies the platform's `NotificationEvent`.
- The language sent is the member's own, then the pack's default, then English.

| Refusal                                          | When                                                                           |
| ------------------------------------------------ | ------------------------------------------------------------------------------ |
| 404 `resource_not_found`                         | An unknown event, or a channel it is not sent on                               |
| 409 `notification.business_date_missing`         | No business date to read the pack on                                           |
| 422 `notification.template_language_unsupported` | The pack does not have the language; a stored text can still be switched off   |
| 422 `notification.template_subject_invalid`      | An email without a one-line subject, or an SMS with one                        |
| 422 `notification.template_body_invalid`         | Too long, or a control character other than a line feed                        |
| 422 `notification.template_placeholder_invalid`  | An unknown placeholder, a stray brace, or a confirmation code without `{code}` |
