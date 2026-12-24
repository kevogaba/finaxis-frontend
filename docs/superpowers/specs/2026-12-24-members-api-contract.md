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
