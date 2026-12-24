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

## `GET /api/v1/members/{member_id}/identifiers`

`member_id`, `row_version`, `masked` and `identifiers`, by type: `id`, `identifier_type`, `value`,
`verification_status` (`UNVERIFIED`, `VERIFIED`, `FAILED`) and `expires_on`. At most one of each type:
`NATIONAL_ID`, `PASSPORT`, `TAX_ID`, `REGISTRATION_NUMBER`, `PHONE`, `EMAIL`. A phone number and an email address
are never verified.

Values are whole only for the author of a `DRAFT` (`masked: false`). Everyone else gets the last four characters
(never more than half), or an email address's first letter and domain.

## `GET /api/v1/members/{member_id}/related-parties`

`member_id`, `row_version`, `masked` and `related_parties`, in the order they were added and at most 20 stated in
one save: `id`, `relation_kind` (`NEXT_OF_KIN`, `NOMINEE`, `BENEFICIARY`), `full_name`, `relationship`, `contact`,
`allocation_percent` (a nominee's share, decimal text with two places), `date_of_birth`, `guardian_name`,
`guardian_contact`, `identification_type` (`NATIONAL_ID`, `PASSPORT`, `BIRTH_CERTIFICATE`) and
`identification_number`. Contacts and identification numbers are masked as identifiers are. Names and dates are not.

## Refusals of the three record reads

| Refusal                     | When                                                                                                     |
| --------------------------- | -------------------------------------------------------------------------------------------------------- |
| 400 `invalid_parameter`     | The id is not a UUID                                                                                     |
| 403 `forbidden`             | `member.view` is held nowhere; or, for a branch-scoped reader, the member is another branch's or unknown |
| 404 `resource_not_found`    | A tenant-wide reader names an unknown member                                                             |
| 409 `data_keys.unavailable` | A protected value cannot be opened                                                                       |
