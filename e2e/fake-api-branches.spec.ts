import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  APPROVAL_SCENARIO_IDS,
  BRANCH_SCENARIO_IDS,
  IDS,
  type ScenarioName,
} from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const DRAFT_BODY = {
  branch_name: 'Nairobi CBD Branch',
  branch_type: 'OPERATIONS',
  timezone: 'Africa/Nairobi',
};

/** The `action`s audited on one branch, with their reasons (rows written in one request share a
 * timestamp, so their order isn't asserted). */
async function auditedOn(
  request: APIRequestContext,
  headers: Record<string, string>,
  branchId: string,
) {
  const page = await request.get(api(`/tenant/audit-events?entity_id=${branchId}&size=100`), {
    headers,
  });
  const { items } = (await page.json()) as { items: { action: string; reason: string | null }[] };
  return items.map(({ action, reason }) => ({ action, reason }));
}

test.describe('fake API branches (contract §E.3–§E.4)', () => {
  // BG-03 (platform #154): the selected branch no longer pins administration.
  test('reaches any branch from a branch context with a tenant-wide grant', async ({ request }) => {
    const atHeadOffice = await contextFor(request, 'branches', IDS.headOffice);
    const own = await request.get(api(`/branches/${IDS.headOffice}`), { headers: atHeadOffice });
    expect(own.status()).toBe(200);
    expect(await own.json()).toMatchObject({
      branch_code: 'HEAD_OFFICE',
      address: {},
      opened_on: null,
      closed_on: null,
    });
    // Another branch, a pending one, and an unknown id: read, activated, and 404.
    const westlands = await request.get(api(`/branches/${IDS.westlands}`), {
      headers: atHeadOffice,
    });
    expect(westlands.status()).toBe(200);
    expect(
      (
        await request.post(api(`/branches/${BRANCH_SCENARIO_IDS.thikaRoad}/activate`), {
          headers: atHeadOffice,
          data: {},
        })
      ).status(),
    ).toBe(200);
    expect(
      (await request.get(api(`/branches/${randomUUID()}`), { headers: atHeadOffice })).status(),
    ).toBe(404);
    expect(
      (
        await request.post(api(`/branches/${randomUUID()}/suspend`), {
          headers: atHeadOffice,
          data: { reason: 'Cash audit' },
        })
      ).status(),
    ).toBe(404);
  });

  // An explicit branch_id is honoured, a user_id search spans every branch, and a search with
  // neither defaults to the selected branch (BranchAssignmentController).
  test('searches assignments by branch_id or user_id, whichever branch is selected', async ({
    request,
  }) => {
    const atHeadOffice = await contextFor(request, 'branches', IDS.headOffice);
    const search = async (query: string) =>
      (await (
        await request.get(api(`/tenant/branch-assignments${query}`), { headers: atHeadOffice })
      ).json()) as { items: { branch_id: string; user_id: string }[] };

    const westlands = await search(`?branch_id=${IDS.westlands}`);
    expect(new Set(westlands.items.map((row) => row.branch_id))).toEqual(new Set([IDS.westlands]));
    expect(westlands.items).toHaveLength(3);
    const peter = await search(`?user_id=${BRANCH_SCENARIO_IDS.peter}`);
    expect(peter.items.map((row) => row.branch_id).sort()).toEqual(
      [IDS.headOffice, IDS.westlands].sort(),
    );
    const neither = await search('');
    expect(new Set(neither.items.map((row) => row.branch_id))).toEqual(new Set([IDS.headOffice]));
  });

  // BG-15: `active_user_count` on a list item (distinct users with an ACTIVE assignment), withheld
  // (null) for a branch the caller may not list the assignments of; the detail carries none.
  test("counts a branch's active users, and withholds the count without branch_assignment.view", async ({
    request,
  }) => {
    interface Row {
      id: string;
      branch_code: string;
      active_user_count: number | null;
    }
    const list = async (scenario: ScenarioName, branchId: string | null = null) => {
      const headers = await contextFor(request, scenario, branchId);
      const page = (await (await request.get(api('/branches?size=100'), { headers })).json()) as {
        items: Row[];
      };
      return Object.fromEntries(page.items.map((row) => [row.branch_code, row.active_user_count]));
    };
    // A branch nobody is assigned to counts 0; only a missing permission withholds.
    expect(await list('branches')).toMatchObject({ HEAD_OFFICE: 2, WESTLANDS: 3, KISUMU: 0 });
    // The branch-scoped holder lists, and counts, only the branch the grant covers.
    expect(await list('branches-branch-scoped', IDS.headOffice)).toEqual({ HEAD_OFFICE: 2 });
    // Every branch is listed (tenant-wide branch.view), but only Head Office's assignments are
    // viewable: its count shows and the rest are withheld, row by row.
    expect(await list('branches-assignment-view-scoped')).toMatchObject({
      HEAD_OFFICE: 2,
      WESTLANDS: null,
      KISUMU: null,
    });
    const withheld = await list('approvals-limited');
    expect(Object.keys(withheld).length).toBeGreaterThan(0);
    expect(Object.values(withheld).every((count) => count === null)).toBe(true);

    const headers = await contextFor(request, 'branches', null);
    const detail = await request.get(api(`/branches/${IDS.westlands}`), { headers });
    expect(Object.keys((await detail.json()) as object)).not.toContain('active_user_count');
  });

  // A branch-scope grant counts only on its own ACTIVE branch (platform #242), and a mutation's
  // own gate reads the selected branch's grants.
  test('refuses a branch-scoped caller every other branch with 403, never 404', async ({
    request,
  }) => {
    const atHeadOffice = await contextFor(request, 'branches-branch-scoped', IDS.headOffice);
    const get = (path: string) => request.get(api(path), { headers: atHeadOffice });
    expect((await get(`/branches/${IDS.headOffice}`)).status()).toBe(200);
    for (const branchId of [IDS.westlands, BRANCH_SCENARIO_IDS.thikaRoad, randomUUID()]) {
      const refused = await get(`/branches/${branchId}`);
      expect(refused.status(), branchId).toBe(403);
      expect(await refused.json()).toMatchObject({ code: 'forbidden' });
    }
    // The route's own gate passes (branch.suspend at the selected Head Office); the target check
    // names the code it lacks at Westlands.
    const suspend = await request.post(api(`/branches/${IDS.westlands}/suspend`), {
      headers: atHeadOffice,
      data: { reason: 'Cash audit' },
    });
    expect(suspend.status()).toBe(403);
    expect(await suspend.json()).toMatchObject({ detail: 'Missing permission: branch.suspend.' });
    // A pending or draft branch is acted on tenant-wide only: no return, no discard (BG-01). The
    // route's own gate passes at Head Office, and the target check names the intent's code.
    for (const [path, branchId, code] of [
      ['return', BRANCH_SCENARIO_IDS.thikaRoad, 'branch.approve'],
      ['discard', BRANCH_SCENARIO_IDS.karen, 'branch.create'],
    ] as const) {
      const refused = await request.post(api(`/branches/${branchId}/${path}`), {
        headers: atHeadOffice,
        data: { reason: 'Wrong name' },
      });
      expect(refused.status(), path).toBe(403);
      expect(await refused.json()).toMatchObject({
        code: 'forbidden',
        detail: `Missing permission: ${code}.`,
      });
    }

    // The list is target-aware too: the ACTIVE branches the grant covers (BG-03).
    const listed = (await (await get('/branches')).json()) as {
      items: { id: string }[];
      page: { total_items: number };
    };
    expect(listed.items.map((branch) => branch.id)).toEqual([IDS.headOffice]);
    expect(listed.page.total_items).toBe(1);

    // Assignments: only Head Office's are visible, and another branch is a 403.
    expect((await get(`/tenant/branch-assignments?branch_id=${IDS.westlands}`)).status()).toBe(403);
    const peter = (await (
      await get(`/tenant/branch-assignments?user_id=${BRANCH_SCENARIO_IDS.peter}`)
    ).json()) as { items: { branch_id: string }[] };
    expect(peter.items.map((row) => row.branch_id)).toEqual([IDS.headOffice]);
    for (const assignmentId of [BRANCH_SCENARIO_IDS.peterAtWestlands, randomUUID()]) {
      const revoke = await request.delete(api(`/tenant/branch-assignments/${assignmentId}`), {
        headers: atHeadOffice,
      });
      expect(revoke.status(), assignmentId).toBe(403);
    }
    const assign = await request.post(api('/tenant/branch-assignments'), {
      headers: atHeadOffice,
      data: {
        user_id: BRANCH_SCENARIO_IDS.mary,
        branch_id: IDS.westlands,
        assignment_type: 'OPERATE',
      },
    });
    expect(assign.status()).toBe(403);

    // At All branches the grant still reads Head Office, but a mutation's gate refuses it, naming
    // nothing (Spring's `@PreAuthorize` refusal).
    const institution = await contextFor(request, 'branches-branch-scoped', null);
    expect(
      (await request.get(api(`/branches/${IDS.headOffice}`), { headers: institution })).status(),
    ).toBe(200);
    const listedThere = (await (
      await request.get(api('/branches'), { headers: institution })
    ).json()) as { items: { id: string }[] };
    expect(listedThere.items.map((branch) => branch.id)).toEqual([IDS.headOffice]);
    const gated = await request.post(api(`/branches/${IDS.headOffice}/suspend`), {
      headers: institution,
      data: { reason: 'Cash audit' },
    });
    expect(gated.status()).toBe(403);
    expect(await gated.json()).toMatchObject({
      code: 'forbidden',
      detail: 'You are not permitted to perform this action.',
    });
  });

  // BG-03: the route's own gate reads the selected context, the service the target, so one role
  // held at two branches acts on either while one of them is selected.
  test('acts on another branch through the same role there, from either of its branches', async ({
    request,
  }) => {
    const atHeadOffice = await contextFor(request, 'branches-two-branch-scoped', IDS.headOffice);
    const listed = (await (
      await request.get(api('/branches?sort_by=branchName&sort_dir=ASC'), { headers: atHeadOffice })
    ).json()) as { items: { id: string }[] };
    expect(listed.items.map((branch) => branch.id)).toEqual([IDS.headOffice, IDS.westlands]);

    const assign = await request.post(api('/tenant/branch-assignments'), {
      headers: atHeadOffice,
      data: {
        user_id: BRANCH_SCENARIO_IDS.mary,
        branch_id: IDS.westlands,
        assignment_type: 'OPERATE',
      },
    });
    expect(assign.status()).toBe(201);
    const revoke = await request.delete(
      api(`/tenant/branch-assignments/${BRANCH_SCENARIO_IDS.peterAtWestlands}`),
      { headers: atHeadOffice },
    );
    expect(revoke.status()).toBe(200);
    const suspend = await request.post(api(`/branches/${IDS.westlands}/suspend`), {
      headers: atHeadOffice,
      data: { reason: 'Cash audit' },
    });
    expect(suspend.status()).toBe(200);
    expect(await suspend.json()).toMatchObject({ status: 'SUSPENDED' });

    // At All branches the same grants pass no route gate.
    const institution = await contextFor(request, 'branches-two-branch-scoped', null);
    const gated = await request.post(api(`/branches/${IDS.headOffice}/suspend`), {
      headers: institution,
      data: { reason: 'Cash audit' },
    });
    expect(gated.status()).toBe(403);
  });

  test('records the drafter and refuses their own activation (maker-checker)', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'branches', null);
    const created = await request.post(api('/branches'), {
      headers,
      data: {
        branch_code: 'NAIROBI_CBD',
        branch_name: 'Nairobi CBD Branch',
        branch_type: 'OPERATIONS',
        parent_branch_id: null,
        timezone: 'Africa/Nairobi',
      },
    });
    expect(created.status()).toBe(201);
    const { branch_id: branchId } = (await created.json()) as { branch_id: string };

    expect(
      (await request.post(api(`/branches/${branchId}/submit`), { headers, data: {} })).status(),
    ).toBe(200);
    // BG-08: the record names its creator and its latest submitter.
    const jane = { id: IDS.jane, display_name: 'Backend Jane Manager' };
    expect(
      await (await request.get(api(`/branches/${branchId}`), { headers })).json(),
    ).toMatchObject({ created_by: jane, submitted_by: jane });
    const own = await request.post(api(`/branches/${branchId}/activate`), { headers, data: {} });
    expect(own.status()).toBe(403);
    // BG-08: its own code, never the `forbidden` of a missing permission.
    expect(await own.json()).toMatchObject({ code: 'lifecycle.approver_is_branch_maker' });
    expect(await auditedOn(request, headers, branchId)).toContainEqual({
      action: 'branch.activate',
      reason: 'lifecycle.approver_is_branch_maker',
    });
    // Before the state: the drafter's DRAFT, which alone would be a 409, is refused by name too.
    const draft = await request.post(api('/branches'), {
      headers,
      data: {
        branch_code: 'NAIROBI_CBD_2',
        branch_name: 'Nairobi CBD Annex',
        branch_type: 'OPERATIONS',
        parent_branch_id: null,
        timezone: 'Africa/Nairobi',
      },
    });
    const { branch_id: draftId } = (await draft.json()) as { branch_id: string };
    const early = await request.post(api(`/branches/${draftId}/activate`), { headers, data: {} });
    expect(early.status()).toBe(403);
    expect(await early.json()).toMatchObject({ code: 'lifecycle.approver_is_branch_maker' });

    const drafts = await request.get(
      api(
        `/tenant/audit-events?entity_type=BRANCH&entity_id=${branchId}&action=branch.create_draft`,
      ),
      { headers },
    );
    expect(await drafts.json()).toMatchObject({ items: [{ actor_id: IDS.jane }] });
    expect(
      (
        await request.post(api(`/branches/${BRANCH_SCENARIO_IDS.thikaRoad}/activate`), {
          headers,
          data: {},
        })
      ).status(),
    ).toBe(200);
  });

  test("guards close and a staff member's last assignment", async ({ request }) => {
    const headers = await contextFor(request, 'branches', null);
    expect(
      (
        await request.post(api(`/branches/${IDS.westlands}/close`), {
          headers,
          data: { reason: 'Relocating' },
        })
      ).status(),
    ).toBe(409);
    expect(
      (
        await request.delete(
          api(`/tenant/branch-assignments/${BRANCH_SCENARIO_IDS.maryAtWestlands}`),
          { headers },
        )
      ).status(),
    ).toBe(409);
    const revoked = await request.delete(
      api(`/tenant/branch-assignments/${BRANCH_SCENARIO_IDS.peterAtWestlands}`),
      { headers },
    );
    expect(revoked.status()).toBe(200);
    // The platform answers with the row read back, BranchAssignmentDetailResponse (contract §E.3).
    const detail = (await revoked.json()) as Record<string, unknown>;
    expect(Object.keys(detail).sort()).toEqual(
      [
        'id',
        'organisation_id',
        'user_id',
        'branch_id',
        'assignment_type',
        'status',
        'assigned_at',
        'assigned_by',
        'revoked_at',
        'revoked_by',
        'created_at',
        'updated_at',
        'username',
        'display_name',
        'branch_name',
      ].sort(),
    );
    expect(detail).toMatchObject({
      id: BRANCH_SCENARIO_IDS.peterAtWestlands,
      organisation_id: IDS.greenfield,
      user_id: BRANCH_SCENARIO_IDS.peter,
      branch_id: IDS.westlands,
      status: 'REVOKED',
      revoked_by: IDS.jane,
      branch_name: 'Westlands Branch',
    });
    expect(Date.parse(String(detail.revoked_at))).not.toBeNaN();
    expect(detail.updated_at).toBe(detail.revoked_at);
  });

  test('answers an off-list branch sort_by as a 400, including names every object inherits', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'default', null);
    // BG-26: only the five camelCase keys sort; a name from Object.prototype is no key.
    for (const sortBy of ['branch_code', 'toString', 'constructor', '__proto__']) {
      const refused = await request.get(api(`/branches?sort_by=${sortBy}`), { headers });
      expect(refused.status(), sortBy).toBe(400);
      expect(await refused.json()).toMatchObject({
        code: 'invalid_parameter',
        violations: [
          {
            field: 'sort_by',
            message:
              'Sort field must be one of: branchCode, branchName, branchType, createdAt, status.',
          },
        ],
      });
    }
    const sideways = await request.get(api('/branches?sort_dir=up'), { headers });
    expect(sideways.status()).toBe(400);
    expect(await sideways.json()).toMatchObject({ violations: [{ field: 'sort_dir' }] });
    const sorted = await request.get(api('/branches?sort_by=branchCode&sort_dir=ASC'), { headers });
    expect(sorted.status()).toBe(200);

    // The route has no endpoint gate, and FoundationQueryService.searchBranches checks the sort
    // before branch.view: a caller who can't list (the 403 is the control) meets the 400 first.
    const cannotList = await contextFor(request, 'no-branch-view', IDS.headOffice);
    const refused = await request.get(api('/branches'), { headers: cannotList });
    expect(refused.status()).toBe(403);
    expect(await refused.json()).toMatchObject({
      code: 'forbidden',
      detail: 'You are not permitted to perform this action.',
    });
    const refusedFirst = await request.get(api('/branches?sort_by=branch_code'), {
      headers: cannotList,
    });
    expect(refusedFirst.status()).toBe(400);
    expect(await refusedFirst.json()).toMatchObject({ violations: [{ field: 'sort_by' }] });
  });

  test('refuses a malformed parent_branch_id as invalid_json, accepting any case of a real one', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'branches', null);
    const draft = (code: string, parent: string | null) =>
      request.post(api('/branches'), {
        headers,
        data: {
          branch_code: code,
          branch_name: 'Nairobi CBD Branch',
          branch_type: 'OPERATIONS',
          parent_branch_id: parent,
          timezone: 'Africa/Nairobi',
        },
      });

    // The decode fails before the field checks, so a short code can't turn it into validation_failed.
    for (const code of ['NAIROBI_CBD', 'a']) {
      const malformed = await draft(code, 'not-a-uuid');
      expect(malformed.status(), code).toBe(400);
      expect(await malformed.json()).toMatchObject({ code: 'invalid_json' });
    }

    // The controls: no parent, and a real parent whose id is written in capitals.
    expect((await draft('NAIROBI_CBD', null)).status()).toBe(201);
    const parent = await draft('KILIMANI', null);
    const { branch_id: parentId } = (await parent.json()) as { branch_id: string };
    const upper = parentId.toUpperCase();
    expect(upper).not.toBe(parentId);
    const child = await draft('KILIMANI_ANNEX', upper);
    expect(child.status()).toBe(201);
    const { branch_id: childId } = (await child.json()) as { branch_id: string };
    const read = await request.get(api(`/branches/${childId}`), { headers });
    expect(await read.json()).toMatchObject({ parent_branch_id: parentId });
  });

  test('rejects unknown properties and searches tenant users', async ({ request }) => {
    const headers = await contextFor(request, 'branches', null);
    const camel = await request.post(api('/branches'), { headers, data: { branchCode: 'X1' } });
    expect(camel.status()).toBe(400);
    expect(await camel.json()).toMatchObject({ code: 'invalid_json' });

    const users = await request.get(api('/tenant/users?q=peter'), { headers });
    expect(await users.json()).toMatchObject({
      items: [
        {
          id: BRANCH_SCENARIO_IDS.peter,
          display_name: 'Peter Otieno',
          membership_status: 'ACTIVE',
        },
      ],
      page: { total_items: 1 },
    });
  });

  // BranchProvisioningService.returnForChanges: one route, two intents, told apart by the caller.
  test('returns a pending branch for its checker and withdraws it for its maker (BG-01)', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'branches', null);
    const thika = BRANCH_SCENARIO_IDS.thikaRoad; // Mary drafted it
    const returned = await request.post(api(`/branches/${thika}/return`), {
      headers,
      data: { reason: 'Fix the parent branch' },
    });
    expect(returned.status()).toBe(200);
    expect(await returned.json()).toMatchObject({
      id: thika,
      status: 'DRAFT',
      status_reason: 'Fix the parent branch',
      created_by: { id: BRANCH_SCENARIO_IDS.mary },
    });
    // A return is the FSM's row only.
    const onThika = await auditedOn(request, headers, thika);
    expect(onThika).toContainEqual({
      action: 'branch.return_for_changes',
      reason: 'Fix the parent branch',
    });
    expect(onThika.map(({ action }) => action)).not.toContain('branch.withdraw');
    // Only PENDING_APPROVAL goes back.
    const again = await request.post(api(`/branches/${thika}/return`), {
      headers,
      data: { reason: 'Again' },
    });
    expect(again.status()).toBe(409);
    expect(await again.json()).toMatchObject({ code: 'conflict' });

    // Jane's own request: she withdraws it, and a withdrawal adds its own row.
    const created = await request.post(api('/branches'), {
      headers,
      data: { ...DRAFT_BODY, branch_code: 'NAIROBI_CBD', parent_branch_id: null },
    });
    const { branch_id: own } = (await created.json()) as { branch_id: string };
    await request.post(api(`/branches/${own}/submit`), { headers, data: {} });
    const withdrawn = await request.post(api(`/branches/${own}/return`), {
      headers,
      data: { reason: 'Wrong name' },
    });
    expect(await withdrawn.json()).toMatchObject({ status: 'DRAFT', status_reason: 'Wrong name' });
    expect(await auditedOn(request, headers, own)).toEqual(
      expect.arrayContaining([
        { action: 'branch.return_for_changes', reason: 'Wrong name' },
        { action: 'branch.withdraw', reason: 'Wrong name' },
      ]),
    );
  });

  test('asks the permission of the caller’s intent, and a reason of 3–500 characters', async ({
    request,
  }) => {
    // Jane holds branch.approve but not branch.create: she returns Victor's request, and can't
    // withdraw her own, even though she could approve it.
    const headers = await contextFor(request, 'approvals', null);
    const own = await request.post(api(`/branches/${APPROVAL_SCENARIO_IDS.naivasha}/return`), {
      headers,
      data: { reason: 'Wrong name' },
    });
    expect(own.status()).toBe(403);
    expect(await own.json()).toMatchObject({
      code: 'forbidden',
      detail: 'Missing permission: branch.create.',
    });
    const theirs = await request.post(api(`/branches/${APPROVAL_SCENARIO_IDS.kericho}/return`), {
      headers,
      data: { reason: 'Wrong name' },
    });
    expect(theirs.status()).toBe(200);

    // The read-only default holds neither code. The platform refuses it at the route's own gate,
    // whose detail is generic, so only the status and code are pinned.
    const reader = await contextFor(request, 'default', null);
    const refused = await request.post(api(`/branches/${IDS.westlands}/return`), {
      headers: reader,
      data: { reason: 'Wrong name' },
    });
    expect(refused.status()).toBe(403);
    expect(await refused.json()).toMatchObject({ code: 'forbidden' });

    const branches = await contextFor(request, 'branches', null);
    const thika = BRANCH_SCENARIO_IDS.thikaRoad;
    for (const [data, code] of [
      [undefined, 'invalid_json'],
      [{}, 'invalid_json'],
      [{ reason: 'ab' }, 'validation_failed'],
      [{ reason: 'x'.repeat(501) }, 'validation_failed'],
      [{ reason: 'Fine', note: 'x' }, 'invalid_json'],
    ] as const) {
      for (const path of ['return', 'discard']) {
        const id = path === 'return' ? thika : BRANCH_SCENARIO_IDS.karen;
        const bad = await request.post(api(`/branches/${id}/${path}`), {
          headers: branches,
          data,
        });
        expect(bad.status(), `${path} ${JSON.stringify(data)}`).toBe(400);
        expect(await bad.json()).toMatchObject({ code });
      }
    }
  });

  test('discards a draft, which keeps its code, but never the head office (#222)', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'branches', null);
    const karen = BRANCH_SCENARIO_IDS.karen;
    const discarded = await request.post(api(`/branches/${karen}/discard`), {
      headers,
      data: { reason: 'Opened by mistake' },
    });
    expect(discarded.status()).toBe(200);
    expect(await discarded.json()).toMatchObject({
      status: 'CLOSED',
      status_reason: 'Opened by mistake',
      closed_on: '07-09-2026',
      opened_on: null,
    });
    expect(await auditedOn(request, headers, karen)).toContainEqual({
      action: 'branch.discard',
      reason: 'Opened by mistake',
    });
    // The code stays taken, and a closed branch is no draft.
    const reuse = await request.post(api('/branches'), {
      headers,
      data: { ...DRAFT_BODY, branch_code: 'KAREN', parent_branch_id: null },
    });
    expect(reuse.status()).toBe(409);
    const twice = await request.post(api(`/branches/${karen}/discard`), {
      headers,
      data: { reason: 'Again' },
    });
    expect(await twice.json()).toMatchObject({ code: 'conflict' });

    // The head office is refused by its code, before its state.
    const head = await request.post(api(`/branches/${IDS.headOffice}/discard`), {
      headers,
      data: { reason: 'Never' },
    });
    expect(head.status()).toBe(409);
    expect(await head.json()).toMatchObject({ code: 'lifecycle.head_office_branch_protected' });
  });

  test('refuses to discard a draft with an active child branch (the closure guard)', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'branches', null);
    // Maker-checker off, so Jane can activate the child she drafted (ADR 0032).
    await request.put(api('/tenant/settings/require_maker_checker_for_branch_creation'), {
      headers,
      data: { value: 'false', reason: 'One-person test' },
    });
    const draft = async (code: string, parent: string | null) => {
      const created = await request.post(api('/branches'), {
        headers,
        data: { ...DRAFT_BODY, branch_code: code, parent_branch_id: parent },
      });
      return ((await created.json()) as { branch_id: string }).branch_id;
    };
    const parent = await draft('KILIMANI', null);
    const child = await draft('KILIMANI_ANNEX', parent);
    await request.post(api(`/branches/${child}/submit`), { headers, data: {} });
    expect(
      (await request.post(api(`/branches/${child}/activate`), { headers, data: {} })).status(),
    ).toBe(200);

    const refused = await request.post(api(`/branches/${parent}/discard`), {
      headers,
      data: { reason: 'Opened by mistake' },
    });
    expect(refused.status()).toBe(409);
    expect(await refused.json()).toMatchObject({ code: 'conflict' });
  });

  // The platform refuses the read-only default at the route's own gate, with a generic detail.
  test('needs branch.create to discard', async ({ request }) => {
    const reader = await contextFor(request, 'default', null);
    const refused = await request.post(api(`/branches/${IDS.westlands}/discard`), {
      headers: reader,
      data: { reason: 'Opened by mistake' },
    });
    expect(refused.status()).toBe(403);
    expect(await refused.json()).toMatchObject({ code: 'forbidden' });
  });

  // BG-13: the platform at 6a8ea28 stores and returns the address and the lifecycle dates.
  test('returns the stored address, and dates the first activation and the closure', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'branches', null);
    const address = { line_1: 'Kenyatta Avenue', city: 'Nairobi', building: 'Block B' };
    const created = await request.post(api('/branches'), {
      headers,
      data: {
        ...DRAFT_BODY,
        branch_code: 'NAIROBI_CBD',
        parent_branch_id: IDS.headOffice,
        address,
      },
    });
    const { branch_id: branchId } = (await created.json()) as { branch_id: string };
    expect(
      await (await request.get(api(`/branches/${branchId}`), { headers })).json(),
    ).toMatchObject({ address, opened_on: null, closed_on: null });
    // List items carry the parent (BG-09), never the address.
    const listed = await request.get(api('/branches?q=NAIROBI_CBD'), { headers });
    const [item] = ((await listed.json()) as { items: Record<string, unknown>[] }).items;
    expect(item).toMatchObject({ id: branchId, parent_branch_id: IDS.headOffice });
    expect(item).not.toHaveProperty('address');
    // ApiJsonCodec keeps Jackson's scalar coercion: a number or boolean is stored as its text; a
    // nested value isn't an address.
    const coerced = await request.post(api('/branches'), {
      headers,
      data: { ...DRAFT_BODY, branch_code: 'FLOORS', address: { floor: 3, lift: true } },
    });
    const { branch_id: coercedId } = (await coerced.json()) as { branch_id: string };
    expect(
      await (await request.get(api(`/branches/${coercedId}`), { headers })).json(),
    ).toMatchObject({ address: { floor: '3', lift: 'true' } });
    const bad = await request.post(api('/branches'), {
      headers,
      data: { ...DRAFT_BODY, branch_code: 'BAD', address: { floor: { level: 3 } } },
    });
    expect(await bad.json()).toMatchObject({ code: 'invalid_json' });

    // The tenant's business date: set by the first activation and kept on reactivation.
    const thika = BRANCH_SCENARIO_IDS.thikaRoad;
    const activated = await request.post(api(`/branches/${thika}/activate`), { headers, data: {} });
    expect(await activated.json()).toMatchObject({ opened_on: '07-09-2026', closed_on: null });
    await request.post(api(`/branches/${thika}/suspend`), { headers, data: { reason: 'Audit' } });
    const back = await request.post(api(`/branches/${thika}/reactivate`), { headers, data: {} });
    expect(await back.json()).toMatchObject({ status: 'ACTIVE', opened_on: '07-09-2026' });
    const closed = await request.post(api(`/branches/${thika}/close`), {
      headers,
      data: { reason: 'Merged' },
    });
    expect(await closed.json()).toMatchObject({ opened_on: '07-09-2026', closed_on: '07-09-2026' });
  });

  test('updates a draft or active branch with only the fields it is sent (BG-13)', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'branches', null);
    const westlands = IDS.westlands;
    const patch = (data?: unknown, id: string = westlands) =>
      request.patch(api(`/branches/${id}`), { headers, data });

    const renamed = await patch({ branch_name: 'Westlands Mall', address: { city: 'Nairobi' } });
    expect(renamed.status()).toBe(200);
    expect(await renamed.json()).toMatchObject({
      id: westlands,
      branch_name: 'Westlands Mall',
      branch_code: 'WESTLANDS',
      timezone: 'Africa/Nairobi',
      address: { city: 'Nairobi' },
    });
    // Field names only: an address is personal data (BranchProvisioningService.update).
    const audited = await request.get(
      api(`/tenant/audit-events?entity_id=${westlands}&action=branch.update`),
      { headers },
    );
    const { items } = (await audited.json()) as { items: { id: string; actor_id: string }[] };
    expect(items).toMatchObject([{ actor_id: IDS.jane }]);
    const detail = await request.get(api(`/tenant/audit-events/${items[0]?.id ?? ''}`), {
      headers,
    });
    expect(await detail.json()).toMatchObject({
      metadata_json: '{"changedFields":"branch_name,address"}',
    });

    // A parent set, then detached by an explicit null; an absent field keeps its value.
    expect(await (await patch({ parent_branch_id: IDS.headOffice })).json()).toMatchObject({
      parent_branch_id: IDS.headOffice,
      branch_name: 'Westlands Mall',
    });
    expect(await (await patch({ parent_branch_id: null })).json()).toMatchObject({
      parent_branch_id: null,
    });
    // `{}` clears the address; a zone changes; a draft is editable too.
    expect(await (await patch({ address: {}, timezone: 'Africa/Kampala' })).json()).toMatchObject({
      address: {},
      timezone: 'Africa/Kampala',
    });
    expect((await patch({ branch_name: 'Karen' }, BRANCH_SCENARIO_IDS.karen)).status()).toBe(200);

    for (const [data, code] of [
      [undefined, 'invalid_json'],
      [{}, 'validation_failed'],
      [{ branch_name: null, address: null }, 'validation_failed'],
      [{ branch_code: 'WEST' }, 'invalid_json'],
      [{ branch_type: 'HEAD_OFFICE' }, 'invalid_json'],
      [{ status: 'CLOSED' }, 'invalid_json'],
      [{ branch_name: 'N' }, 'validation_failed'],
      [{ branch_name: '   ' }, 'validation_failed'],
      [{ timezone: ' ' }, 'validation_failed'],
      [{ parent_branch_id: 'not-a-uuid' }, 'invalid_json'],
      [{ address: { floor: { level: 3 } } }, 'invalid_json'],
      [{ address: { floors: [3] } }, 'invalid_json'],
    ] as const) {
      const refused = await patch(data);
      expect(refused.status(), JSON.stringify(data)).toBe(400);
      expect(await refused.json()).toMatchObject({ code });
    }
  });

  test('refuses an edit by state, zone, parent and permission, naming each (BG-13)', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'branches', null);
    const patch = (id: string, data: unknown) =>
      request.patch(api(`/branches/${id}`), { headers, data });
    const refusal = async (id: string, data: unknown) => {
      const response = await patch(id, data);
      return {
        status: response.status(),
        code: ((await response.json()) as { code: string }).code,
      };
    };

    // Only DRAFT or ACTIVE (409 otherwise).
    for (const id of [BRANCH_SCENARIO_IDS.thikaRoad, BRANCH_SCENARIO_IDS.kisumu]) {
      expect(await refusal(id, { branch_name: 'Renamed' })).toEqual({
        status: 409,
        code: 'conflict',
      });
    }
    // A raw offset, the branch as its own parent, or a parent below it: 422.
    expect(await refusal(IDS.westlands, { timezone: '+03:00' })).toEqual({
      status: 422,
      code: 'invalid_operation',
    });
    expect(await refusal(IDS.westlands, { parent_branch_id: IDS.westlands })).toEqual({
      status: 422,
      code: 'invalid_operation',
    });
    // Thika Road sits under the head office.
    expect(
      await refusal(IDS.headOffice, { parent_branch_id: BRANCH_SCENARIO_IDS.thikaRoad }),
    ).toEqual({ status: 422, code: 'invalid_operation' });
    // An unknown parent is 404; a closed one 409.
    expect(
      await refusal(IDS.westlands, { parent_branch_id: '08000000-0000-4000-8000-0000000000ff' }),
    ).toEqual({ status: 404, code: 'resource_not_found' });
    expect(await refusal(IDS.westlands, { parent_branch_id: BRANCH_SCENARIO_IDS.oldTown })).toEqual(
      { status: 409, code: 'conflict' },
    );

    // branch.update is its own permission (V19): without it the route's own gate refuses, naming
    // nothing (Spring's `@PreAuthorize` refusal).
    const reader = await contextFor(request, 'default', null);
    const denied = await request.patch(api(`/branches/${IDS.westlands}`), {
      headers: reader,
      data: { branch_name: 'Renamed' },
    });
    expect(denied.status()).toBe(403);
    expect(await denied.json()).toMatchObject({
      code: 'forbidden',
      detail: 'You are not permitted to perform this action.',
    });
  });

  // BranchController.update: the `@Valid` body resolves before the route's `@PreAuthorize`, which
  // runs before the controller's `{}` check, which runs before the service's target check and 404.
  test("answers an edit's body first, then the route gate, then {}, then the target (BG-13)", async ({
    request,
  }) => {
    const reader = await contextFor(request, 'default', null);
    const editor = await contextFor(request, 'branches', null);
    const scoped = await contextFor(request, 'branches-branch-scoped', IDS.headOffice);
    const refusal = async (headers: Record<string, string>, id: string, data?: unknown) => {
      const response = await request.patch(api(`/branches/${id}`), { headers, data });
      const body = (await response.json()) as { code: string; detail: string };
      return { status: response.status(), code: body.code, detail: body.detail };
    };
    const unknown = randomUUID();

    // The body's 400 comes before the route's 403, and before a 404 or the target's 403.
    for (const [headers, id] of [
      [reader, IDS.westlands],
      [editor, unknown],
      [scoped, IDS.westlands],
    ] as const) {
      expect(await refusal(headers, id)).toMatchObject({ status: 400, code: 'invalid_json' });
      expect(await refusal(headers, id, { branch_code: 'WEST' })).toMatchObject({
        status: 400,
        code: 'invalid_json',
      });
      expect(await refusal(headers, id, { branch_name: 'N' })).toMatchObject({
        status: 400,
        code: 'validation_failed',
      });
    }
    // `{}` is checked in the method body, so the route's gate refuses first.
    expect(await refusal(reader, IDS.westlands, {})).toMatchObject({
      status: 403,
      detail: 'You are not permitted to perform this action.',
    });
    // Past the gate, `{}` precedes the target check and the 404.
    expect(await refusal(editor, unknown, {})).toMatchObject({
      status: 400,
      code: 'validation_failed',
    });
    expect(await refusal(scoped, IDS.westlands, {})).toMatchObject({
      status: 400,
      code: 'validation_failed',
    });
  });

  // BG-03: the route's gate reads the selected context, the service the grant at the target, which
  // counts only while that branch is ACTIVE (#242).
  test('edits through a branch-scope grant only at its ACTIVE branch, with it selected', async ({
    request,
  }) => {
    const atHeadOffice = await contextFor(request, 'branches-branch-scoped', IDS.headOffice);
    const patch = (headers: Record<string, string>, id: string) =>
      request.patch(api(`/branches/${id}`), { headers, data: { branch_name: 'Renamed' } });

    const own = await patch(atHeadOffice, IDS.headOffice);
    expect(own.status()).toBe(200);
    expect(await own.json()).toMatchObject({ branch_name: 'Renamed' });
    // Another branch, a draft, or an unknown id: the target check names the code, never a 404.
    for (const id of [IDS.westlands, BRANCH_SCENARIO_IDS.karen, randomUUID()]) {
      const refused = await patch(atHeadOffice, id);
      expect(refused.status(), id).toBe(403);
      expect(await refused.json()).toMatchObject({ detail: 'Missing permission: branch.update.' });
    }
    // At All branches the route's own gate refuses it, naming nothing.
    const institution = await contextFor(request, 'branches-branch-scoped', null);
    const gated = await patch(institution, IDS.headOffice);
    expect(gated.status()).toBe(403);
    expect(await gated.json()).toMatchObject({
      detail: 'You are not permitted to perform this action.',
    });
  });

  test("refuses an editor's activation, unless the branch maker-checker switch is off", async ({
    request,
  }) => {
    const headers = await contextFor(request, 'branches', null);
    const thika = BRANCH_SCENARIO_IDS.thikaRoad; // Mary drafted it
    await request.post(api(`/branches/${thika}/return`), {
      headers,
      data: { reason: 'Fix the name' },
    });
    expect(
      (
        await request.patch(api(`/branches/${thika}`), {
          headers,
          data: { branch_name: 'Thika Road Mall' },
        })
      ).status(),
    ).toBe(200);
    await request.post(api(`/branches/${thika}/submit`), { headers, data: {} });

    const refused = await request.post(api(`/branches/${thika}/activate`), { headers, data: {} });
    expect(refused.status()).toBe(403);
    expect(await refused.json()).toMatchObject({ code: 'lifecycle.approver_is_branch_modifier' });
    // Recorded independently of the refused request (#251): DENIED, HIGH, the code as its reason.
    const denied = await request.get(
      api(`/tenant/audit-events?entity_id=${thika}&action=branch.activate`),
      { headers },
    );
    expect(((await denied.json()) as { items: unknown[] }).items).toEqual([
      expect.objectContaining({
        actor_id: IDS.jane,
        branch_id: thika,
        resource_type: 'BRANCH',
        resource_id: thika,
        outcome: 'DENIED',
        severity: 'HIGH',
        reason: 'lifecycle.approver_is_branch_modifier',
      }),
    ]);

    await request.put(api('/tenant/settings/require_maker_checker_for_branch_creation'), {
      headers,
      data: { value: 'false', reason: 'One-person test' },
    });
    const allowed = await request.post(api(`/branches/${thika}/activate`), { headers, data: {} });
    expect(allowed.status()).toBe(200);
    expect(await auditedOn(request, headers, thika)).toContainEqual({
      action: 'branch.self_approve',
      reason: null,
    });
  });
});
