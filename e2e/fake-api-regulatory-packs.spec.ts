import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { IDS } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const PACKS = '/platform/regulatory-packs';

/** The fixed ids the fake seeds (`REGULATORY_PACKS`, `REGULATORY_PACK_VERSIONS`). */
const PACK = {
  tier3a: '18000000-0000-4000-8000-000000000001',
  dt: '18000000-0000-4000-8000-000000000003',
  nwdt: '18000000-0000-4000-8000-000000000004',
};
const VERSION = {
  nwdtFirst: '18100000-0000-4000-8000-000000000401',
  nwdtApproved: '18100000-0000-4000-8000-000000000402',
  nwdtPending: '18100000-0000-4000-8000-000000000403',
  tier3aFirst: '18100000-0000-4000-8000-000000000101',
  dtCancelled: '18100000-0000-4000-8000-000000000302',
};

const codeOf = async (response: { json: () => Promise<unknown> }) =>
  ((await response.json()) as { code: string }).code;

test.describe('fake API regulatory packs (platform #513, ADR 0060 W1, W2)', () => {
  test('lists the packs by code, filtered by market and status, and paged', async ({ request }) => {
    const headers = await contextFor(request, 'regulatory-packs', null, IDS.platformOrganisation);

    const all = await request.get(api(PACKS), { headers });
    expect(all.status()).toBe(200);
    const page = (await all.json()) as {
      items: { pack_code: string; regulator: string; licence_class: string }[];
      page: { total_items: number; total_pages: number };
    };
    expect(page.items.map((item) => item.pack_code)).toEqual([
      'KE-SASRA-DT',
      'KE-SASRA-NWDT',
      'TZ-TCDC-TIER3A',
      'TZ-TCDC-TIER3B',
    ]);
    expect(page.items[1]).toMatchObject({ regulator: 'SASRA', licence_class: 'NWDT' });
    expect(page.page.total_items).toBe(4);

    const kenya = await request.get(api(`${PACKS}?market_code=KE&status=ACTIVE`), { headers });
    const inKenya = (await kenya.json()) as { items: { market_code: string }[] };
    expect(inKenya.items.map((item) => item.market_code)).toEqual(['KE', 'KE']);

    const retired = await request.get(api(`${PACKS}?status=RETIRED`), { headers });
    expect(((await retired.json()) as { items: unknown[] }).items).toEqual([]);
  });

  test('refuses a malformed pack filter with a 400', async ({ request }) => {
    const headers = await contextFor(request, 'regulatory-packs', null, IDS.platformOrganisation);

    const lower = await request.get(api(`${PACKS}?market_code=ke`), { headers });
    expect(lower.status()).toBe(400);
    expect(await codeOf(lower)).toBe('invalid_parameter');

    const status = await request.get(api(`${PACKS}?status=DRAFT`), { headers });
    expect(status.status()).toBe(400);
    expect(await codeOf(status)).toBe('invalid_parameter');
  });

  test('refuses a read to a caller without regulatory_pack.view with the unnamed 403 the platform gives', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'regulatory-packs-denied',
      null,
      IDS.platformOrganisation,
    );

    const list = await request.get(api(PACKS), { headers });
    expect(list.status()).toBe(403);
    expect(await codeOf(list)).toBe('forbidden');

    const detail = await request.get(api(`${PACKS}/${PACK.nwdt}`), { headers });
    expect(detail.status()).toBe(403);
    expect(await codeOf(detail)).toBe('forbidden');
  });

  test('refuses a tenant caller with the view for the platform context, after the filters', async ({
    request,
  }) => {
    const tenant = await contextFor(request, 'regulatory-packs-tenant', null);

    const badFilter = await request.get(api(`${PACKS}?market_code=ke`), { headers: tenant });
    expect(badFilter.status()).toBe(400);
    expect(await codeOf(badFilter)).toBe('invalid_parameter');

    const list = await request.get(api(PACKS), { headers: tenant });
    expect(list.status()).toBe(403);
    expect(await codeOf(list)).toBe('platform_context_required');

    const detail = await request.get(api(`${PACKS}/${PACK.nwdt}`), { headers: tenant });
    expect(detail.status()).toBe(403);
    expect(await codeOf(detail)).toBe('platform_context_required');
  });

  test('refuses a malformed path id before the gate, and an unknown pack or version with a 404', async ({
    request,
  }) => {
    const denied = await contextFor(
      request,
      'regulatory-packs-denied',
      null,
      IDS.platformOrganisation,
    );
    const malformed = await request.get(api(`${PACKS}/not-a-uuid`), { headers: denied });
    expect(malformed.status()).toBe(400);
    expect(await codeOf(malformed)).toBe('invalid_parameter');

    const malformedVersion = await request.get(api(`${PACKS}/${PACK.nwdt}/versions/not-a-uuid`), {
      headers: denied,
    });
    expect(malformedVersion.status()).toBe(400);
    expect(await codeOf(malformedVersion)).toBe('invalid_parameter');

    const headers = await contextFor(request, 'regulatory-packs', null, IDS.platformOrganisation);
    const unknownPack = await request.get(api(`${PACKS}/${randomUUID()}`), { headers });
    expect(unknownPack.status()).toBe(404);
    expect(await codeOf(unknownPack)).toBe('regulatory.pack_not_found');

    // A version of another pack is the same 404, and changes nothing.
    const otherPack = await request.get(
      api(`${PACKS}/${PACK.tier3a}/versions/${VERSION.nwdtApproved}`),
      { headers },
    );
    expect(otherPack.status()).toBe(404);
    expect(await codeOf(otherPack)).toBe('regulatory.pack_version_not_found');
  });

  test('lists a pack versions newest first, filtered by status', async ({ request }) => {
    const headers = await contextFor(request, 'regulatory-packs', null, IDS.platformOrganisation);

    const all = await request.get(api(`${PACKS}/${PACK.nwdt}/versions`), { headers });
    expect(all.status()).toBe(200);
    const versions = (await all.json()) as {
      items: {
        version_number: number;
        status: string;
        effective_from: string;
        effective_to: string | null;
      }[];
      page: { total_items: number };
    };
    expect(versions.items.map((item) => item.version_number)).toEqual([3, 2, 1]);
    expect(versions.items.map((item) => item.status)).toEqual([
      'PENDING_APPROVAL',
      'APPROVED',
      'SUPERSEDED',
    ]);
    // Dates are dd-MM-yyyy, and an open version has no end.
    expect(versions.items[1]).toMatchObject({ effective_from: '01-01-2027', effective_to: null });
    expect(versions.items[2]).toMatchObject({
      effective_from: '01-01-2026',
      effective_to: '31-12-2026',
    });
    expect(versions.page.total_items).toBe(3);

    const approved = await request.get(api(`${PACKS}/${PACK.nwdt}/versions?status=APPROVED`), {
      headers,
    });
    const onlyApproved = (await approved.json()) as { items: { id: string }[] };
    expect(onlyApproved.items.map((item) => item.id)).toEqual([VERSION.nwdtApproved]);

    const badStatus = await request.get(api(`${PACKS}/${PACK.nwdt}/versions?status=ACTIVE`), {
      headers,
    });
    expect(badStatus.status()).toBe(400);
    expect(await codeOf(badStatus)).toBe('invalid_parameter');
  });

  test('checks the platform context, then the status and the paging, before the pack of a version list', async ({
    request,
  }) => {
    const tenant = await contextFor(request, 'regulatory-packs-tenant', null);
    const platform = await contextFor(request, 'regulatory-packs', null, IDS.platformOrganisation);
    const versions = `${PACKS}/${PACK.nwdt}/versions`;

    // A tenant caller is refused for the context before the status it sent is read.
    const tenantBadStatus = await request.get(api(`${versions}?status=ACTIVE`), {
      headers: tenant,
    });
    expect(tenantBadStatus.status()).toBe(403);
    expect(await codeOf(tenantBadStatus)).toBe('platform_context_required');

    // The page and size are checked before the pack is read: a bad size on an unknown pack is a 400.
    for (const query of ['size=0', 'size=101', 'size=x', 'page=-1']) {
      const refused = await request.get(api(`${versions}?${query}`), { headers: platform });
      expect(refused.status(), query).toBe(400);
      expect(await codeOf(refused), query).toBe('invalid_parameter');
    }
    const unknownBadSize = await request.get(api(`${PACKS}/${randomUUID()}/versions?size=0`), {
      headers: platform,
    });
    expect(unknownBadSize.status()).toBe(400);
    expect(await codeOf(unknownBadSize)).toBe('invalid_parameter');

    // With a valid query the unknown pack is the 404.
    const unknownPack = await request.get(api(`${PACKS}/${randomUUID()}/versions`), {
      headers: platform,
    });
    expect(unknownPack.status()).toBe(404);
    expect(await codeOf(unknownPack)).toBe('regulatory.pack_not_found');
  });

  test('labels the seeded version 1 with the migration sentinels, and a withdrawn version has no submission', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'regulatory-packs', null, IDS.platformOrganisation);

    // Version 1 of a pack is seeded by V64: its author and approver are the sentinels, not users.
    const seeded = await request.get(api(`${PACKS}/${PACK.nwdt}/versions/${VERSION.nwdtFirst}`), {
      headers,
    });
    const first = (await seeded.json()) as {
      proposed_by: string;
      submitted_by: string;
      approved_by: string;
    };
    expect(first.proposed_by).toBe('00000000-0000-0000-0511-000000000001');
    expect(first.submitted_by).toBe('00000000-0000-0000-0511-000000000001');
    expect(first.approved_by).toBe('00000000-0000-0000-0511-000000000002');

    // A withdrawn version was never submitted: no digest, no submitter, no submission time.
    const withdrawn = await request.get(
      api(`${PACKS}/${PACK.dt}/versions/${VERSION.dtCancelled}`),
      {
        headers,
      },
    );
    const cancelled = (await withdrawn.json()) as {
      status: string;
      content_digest: string | null;
      submitted_by: string | null;
      submitted_at: string | null;
    };
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.content_digest).toBeNull();
    expect(cancelled.submitted_by).toBeNull();
    expect(cancelled.submitted_at).toBeNull();
  });

  test('reads a version with its parameters by key, the value as stored', async ({ request }) => {
    const headers = await contextFor(request, 'regulatory-packs', null, IDS.platformOrganisation);

    const response = await request.get(
      api(`${PACKS}/${PACK.nwdt}/versions/${VERSION.nwdtApproved}`),
      { headers },
    );
    expect(response.status()).toBe(200);
    const detail = (await response.json()) as {
      status: string;
      parameters: {
        parameter_key: string;
        value_type: string;
        value: unknown;
        source_citation: string;
      }[];
      proposed_by: string;
      approved_at: string | null;
    };
    expect(detail.status).toBe('APPROVED');
    expect(detail.parameters.map((parameter) => parameter.parameter_key)).toEqual([
      'default_language',
      'market_currency',
      'min_core_capital_amount',
      'weekend_days',
    ]);
    // A money amount is a decimal string, never a number.
    expect(detail.parameters[2]?.value).toEqual({ amount: '6000000', currency: 'KES' });
    expect(detail.approved_at).toBe('2026-12-02T14:05:00+00:00');
    expect(detail.proposed_by).toBe(IDS.jane);
  });

  test('diffs a version with its predecessor, and a first version with no baseline', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'regulatory-packs', null, IDS.platformOrganisation);

    // The second version's predecessor is the first (superseded on 31-12-2026).
    const approved = await request.get(
      api(`${PACKS}/${PACK.nwdt}/versions/${VERSION.nwdtApproved}/diff`),
      { headers },
    );
    expect(approved.status()).toBe(200);
    const change = (await approved.json()) as {
      against_version_id: string | null;
      differences: {
        parameter_key: string;
        kind: string;
        before: { value: unknown } | null;
        after: { value: unknown } | null;
      }[];
    };
    expect(change.against_version_id).toBe(VERSION.nwdtFirst);
    expect(
      change.differences.map((difference) => [difference.parameter_key, difference.kind]),
    ).toEqual([
      ['min_core_capital_amount', 'CHANGED'],
      ['weekend_days', 'ADDED'],
    ]);
    expect(change.differences[0]?.before?.value).toEqual({ amount: '5000000', currency: 'KES' });
    expect(change.differences[0]?.after?.value).toEqual({ amount: '6000000', currency: 'KES' });
    expect(change.differences[1]?.before).toBeNull();

    // The first version has no predecessor: every key is new.
    const first = await request.get(
      api(`${PACKS}/${PACK.nwdt}/versions/${VERSION.nwdtFirst}/diff`),
      {
        headers,
      },
    );
    const initial = (await first.json()) as {
      against_version_id: string | null;
      differences: { kind: string }[];
    };
    expect(initial.against_version_id).toBeNull();
    expect(initial.differences.every((difference) => difference.kind === 'ADDED')).toBe(true);
    expect(initial.differences.length).toBe(3);

    // A pending version against the approved one it would follow: its one new key.
    const pending = await request.get(
      api(`${PACKS}/${PACK.nwdt}/versions/${VERSION.nwdtPending}/diff`),
      { headers },
    );
    const proposed = (await pending.json()) as {
      against_version_id: string;
      differences: { parameter_key: string; kind: string }[];
    };
    expect(proposed.against_version_id).toBe(VERSION.nwdtApproved);
    expect(proposed.differences).toEqual([
      {
        parameter_key: 'min_liquidity_ratio_pct',
        kind: 'ADDED',
        before: null,
        after: expect.anything(),
      },
    ]);
  });

  test('diffs against a named version of the same pack, and refuses one of another pack', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'regulatory-packs', null, IDS.platformOrganisation);

    // A version against itself is no difference.
    const same = await request.get(
      api(
        `${PACKS}/${PACK.nwdt}/versions/${VERSION.nwdtApproved}/diff?against=${VERSION.nwdtApproved}`,
      ),
      { headers },
    );
    expect(((await same.json()) as { differences: unknown[] }).differences).toEqual([]);

    const other = await request.get(
      api(
        `${PACKS}/${PACK.nwdt}/versions/${VERSION.nwdtApproved}/diff?against=${VERSION.tier3aFirst}`,
      ),
      { headers },
    );
    expect(other.status()).toBe(404);
    expect(await codeOf(other)).toBe('regulatory.pack_version_not_found');

    const malformed = await request.get(
      api(`${PACKS}/${PACK.nwdt}/versions/${VERSION.nwdtApproved}/diff?against=not-a-uuid`),
      { headers },
    );
    expect(malformed.status()).toBe(400);
    expect(await codeOf(malformed)).toBe('invalid_parameter');
  });
});
