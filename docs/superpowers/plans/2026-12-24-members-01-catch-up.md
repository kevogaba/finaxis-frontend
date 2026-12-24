# Members 01: platform catch-up

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the app knows the platform's three newest permissions and names member activity in the audit trail and the change history.

**Architecture:** data only: the view-pair map, the fake catalogue and two vocabularies. No page changes.

**Tech stack:** TypeScript, Vitest, Playwright's fake API.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md`. Platform source at `647a9e9`: `V80`, `V82`, `MemberAuditActions.kt`, `NotificationAuditActions.kt`, `MemberChangeRecorder.kt`.

## Global constraints

- Fake-API files run under plain `node`: relative `.mts` imports, erasable TypeScript only.
- A mutation is paired with exactly the views the platform pairs it with.
- `pnpm check` and `pnpm test:e2e` pass. One commit: `feat(administration): name member activity and the newest permissions`.

## Review focus

- "Member" (a society's member) must not read as "Membership" (a staff user's access): both sit in the audit trail's entity filter. Pinned in Task 2.
- An action the vocabulary does not list still shows through `actionLabel`'s fallback; the existing test covers it.

### Task 1: the three permissions

**Files:**

- Modify: `auth/permission-views.ts`, `e2e/fake-api/catalogue.mts`
- Test: `auth/permission-views.test.ts`, `e2e/fake-api-roles.spec.ts`

**Produces:** `requiredViews('member_identity.verify')` and `requiredViews('notification_template.manage')`, used by chunks 8 and 14.

- [ ] **Step 1: failing tests.** In `auth/permission-views.test.ts`:

```ts
it('pairs the member verification and message template mutations with their views', () => {
  expect(requiredViews('member_identity.verify')).toEqual(['member.view']);
  expect(requiredViews('notification_template.manage')).toEqual(['notification_template.view']);
});
```

In `e2e/fake-api-roles.spec.ts`, change the pinned totals: 134 to 137 (both places) and 133 to 136, and the comment's count.

- [ ] **Step 2:** run `pnpm vitest run auth/permission-views.test.ts`. Expected: FAIL, `[]` received.
- [ ] **Step 3:** add the two pairs to `PERMISSION_VIEWS`, after the `bylaw.*` lines, and three catalogue lines after `background_job.rerun` (columns: code, kind, scope, risk, module, views, name). Take each name and module from `V80` and `V82`:

```
notification_template.view   VIEW     TENANT LOW
notification_template.manage MUTATION TENANT HIGH    requires notification_template.view
member_identity.verify       MUTATION TENANT MEDIUM  requires member.view
```

- [ ] **Step 4:** run the unit test, then `pnpm test:e2e e2e/fake-api-roles.spec.ts --trace off`. Expected: PASS, the view-pair pin included.

### Task 2: the vocabularies

**Files:**

- Modify: `modules/administration/audit/audit-vocabulary.ts`, `modules/administration/configuration-changes/configuration-change-query.ts`
- Test: `modules/administration/audit/audit-vocabulary.test.ts`, `modules/administration/configuration-changes/configuration-change-query.test.ts`

- [ ] **Step 1: failing tests.** Each table row below is an assertion: the audit entity types and actions through `actionLabel(value)` and `AUDIT_ENTITY_TYPES`, the change types through `CONFIGURATION_ENTITY_TYPES`. Add one test that `MEMBER` reads "Member" while `MEMBERSHIP` still reads "Membership".

| Audit action                     | Label                                          | Entity type             |
| -------------------------------- | ---------------------------------------------- | ----------------------- |
| `member.capture`                 | Captured member                                | `MEMBER`                |
| `member.amend`                   | Amended member                                 | `MEMBER`                |
| `member.identifiers_replace`     | Changed identity numbers and contacts          | `MEMBER`                |
| `member.identifier_verify`       | Checked identity number                        | `MEMBER`                |
| `member.identifier_search`       | Searched members by identity number or contact | `MEMBER`                |
| `member.related_parties_replace` | Changed next of kin and nominees               | `MEMBER`                |
| `notification_template.manage`   | Changed message template                       | `NOTIFICATION_TEMPLATE` |

| Audit entity type       | Label            |
| ----------------------- | ---------------- |
| `MEMBER`                | Member           |
| `NOTIFICATION_TEMPLATE` | Message template |

| Change history entity type | Label                             |
| -------------------------- | --------------------------------- |
| `MEMBER`                   | Member                            |
| `MEMBER_ADDRESS`           | Member address                    |
| `MEMBER_IDENTIFIER`        | Member identity number or contact |
| `MEMBER_RELATED_PARTY`     | Next of kin or nominee            |
| `NOTIFICATION_TEMPLATE`    | Message template                  |

- [ ] **Step 2:** run both test files. Expected: FAIL.
- [ ] **Step 3:** add the rows. If a captured platform row shows a different `resource_type` for any action, the platform's wins; check `MemberAuditCommands.kt` and `NotificationTemplateRecorder.kt`.
- [ ] **Step 4:** run both test files. Expected: PASS.

### Task 3: ship

- [ ] Run `pnpm check`, then `pnpm test:e2e --trace off`. Expected: both clean.
- [ ] Commit, push `claude/tender-fermi-7sq0ek-01-catch-up`, and open the draft pull request against `claude/tender-fermi-7sq0ek`.
