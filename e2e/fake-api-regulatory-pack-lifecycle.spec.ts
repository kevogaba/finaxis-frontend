import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { IDS } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const PACKS = '/platform/regulatory-packs';
const TIER3B = '18000000-0000-4000-8000-000000000002';
const NWDT = '18000000-0000-4000-8000-000000000004';
const NWDT_APPROVED = '18100000-0000-4000-8000-000000000402';
const NWDT_PENDING = '18100000-0000-4000-8000-000000000403';

const PERCENT = {
  parameter_key: 'min_liquidity_ratio_pct',
  value_type: 'PERCENT',
  value: '15',
  source_citation: 'GN 675 of 2019, reg 46(1)',
};

/** The four keys every licence class requires (the platform's `EVERY_CLASS`). */
const REQUIRED = [
  {
    parameter_key: 'supported_languages',
    value_type: 'LANGUAGE_LIST',
    value: ['en'],
    source_citation: 'ADR 0060 W7',
  },
  {
    parameter_key: 'default_language',
    value_type: 'LANGUAGE',
    value: 'en',
    source_citation: 'ADR 0060 W7',
  },
  {
    parameter_key: 'market_currency',
    value_type: 'CURRENCY',
    value: 'KES',
    source_citation: 'GN 675 of 2019',
  },
  {
    parameter_key: 'market_timezone',
    value_type: 'TIMEZONE',
    value: 'Africa/Nairobi',
    source_citation: 'GN 675 of 2019',
  },
];

/** A complete parameter set, as the form sends one. */
const SET = [...REQUIRED, PERCENT];

/** A write with a fresh Idempotency-Key, as the form mints one per mount. */
const write = (
  request: APIRequestContext,
  headers: Record<string, string>,
  method: 'post' | 'patch',
  path: string,
  data: unknown,
  key = randomUUID(),
) => request[method](api(path), { headers: { ...headers, 'Idempotency-Key': key }, data });

const codeOf = async (response: APIResponse) => ((await response.json()) as { code: string }).code;

test.describe('fake API regulatory pack versions (platform #513, ADR 0060 W1)', () => {
  test('proposes a version after the predecessor, then refuses a second while one is in preparation', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'regulatory-pack-author',
      null,
      IDS.platformOrganisation,
    );
    const path = `${PACKS}/${TIER3B}/versions`;
    const body = {
      effective_from: '01-07-2027',
      change_summary: 'Liquidity update',
      parameters: SET,
    };

    const created = await write(request, headers, 'post', path, body);
    expect(created.status()).toBe(201);
    expect(await created.json()).toMatchObject({ status: 'DRAFT', effective_from: '01-07-2027' });

    const second = await write(request, headers, 'post', path, body);
    expect(second.status()).toBe(409);
    expect(await codeOf(second)).toBe('regulatory.pack_version_in_preparation');
  });

  test('refuses a start that is not after today, and an unknown or malformed parameter, with named codes', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'regulatory-pack-author',
      null,
      IDS.platformOrganisation,
    );
    const path = `${PACKS}/${TIER3B}/versions`;

    const past = await write(request, headers, 'post', path, {
      effective_from: '01-01-2026',
      change_summary: 'Too early',
      parameters: SET,
    });
    expect(past.status()).toBe(422);
    expect(await codeOf(past)).toBe('regulatory.pack_version_effective_from_not_future');

    const unknown = await write(request, headers, 'post', path, {
      effective_from: '01-07-2027',
      change_summary: 'Unknown key',
      parameters: [{ ...PERCENT, parameter_key: 'no_such_key' }],
    });
    expect(unknown.status()).toBe(422);
    expect(await codeOf(unknown)).toBe('regulatory.parameter_key_unknown');

    const malformed = await write(request, headers, 'post', path, {
      effective_from: '01-07-2027',
      change_summary: 'Bad value',
      parameters: [{ ...PERCENT, value: 'fifteen' }],
    });
    expect(malformed.status()).toBe(422);
    expect(await codeOf(malformed)).toBe('regulatory.parameter_value_invalid');
  });

  test('replays a retried proposal with its key instead of proposing twice', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'regulatory-pack-author',
      null,
      IDS.platformOrganisation,
    );
    const path = `${PACKS}/${TIER3B}/versions`;
    const body = {
      effective_from: '01-07-2027',
      change_summary: 'Replayed',
      parameters: SET,
    };
    const key = randomUUID();

    const first = await write(request, headers, 'post', path, body, key);
    const replay = await write(request, headers, 'post', path, body, key);

    expect(first.status()).toBe(201);
    expect(replay.status()).toBe(first.status());
    expect(await replay.json()).toEqual(await first.json());
  });

  test("refuses the author's own approval of the version they proposed", async ({ request }) => {
    const headers = await contextFor(
      request,
      'regulatory-pack-author',
      null,
      IDS.platformOrganisation,
    );
    const approve = await write(
      request,
      headers,
      'post',
      `${PACKS}/${NWDT}/versions/${NWDT_PENDING}/approve`,
      {},
    );

    expect(approve.status()).toBe(403);
    expect(await codeOf(approve)).toBe('regulatory.pack_version_checker_is_author');
  });

  test('a checker approves a pending version, superseding the approved one before it', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'regulatory-pack-checker',
      null,
      IDS.platformOrganisation,
    );
    const path = `${PACKS}/${NWDT}/versions/${NWDT_PENDING}`;

    const approved = await write(request, headers, 'post', `${path}/approve`, {});
    expect(approved.status()).toBe(200);
    expect(await approved.json()).toMatchObject({ status: 'APPROVED' });

    const predecessor = await request.get(api(`${PACKS}/${NWDT}/versions/${NWDT_APPROVED}`), {
      headers,
    });
    expect(await predecessor.json()).toMatchObject({ status: 'SUPERSEDED' });
  });

  test('a checker returns a pending version with a reason, and refuses a return without one', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'regulatory-pack-checker',
      null,
      IDS.platformOrganisation,
    );
    const path = `${PACKS}/${NWDT}/versions/${NWDT_PENDING}`;

    const missing = await write(request, headers, 'post', `${path}/return`, { reason: '   ' });
    expect(missing.status()).toBe(422);
    expect(await codeOf(missing)).toBe('regulatory.pack_version_reason_required');

    const returned = await write(request, headers, 'post', `${path}/return`, {
      reason: 'The citation does not match the gazette notice.',
    });
    expect(returned.status()).toBe(200);
    expect(await returned.json()).toMatchObject({
      status: 'DRAFT',
      status_reason: 'The citation does not match the gazette notice.',
    });
  });

  test('refuses a set without a required key, and a key stored with another type than the catalogue gives it', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'regulatory-pack-author',
      null,
      IDS.platformOrganisation,
    );
    const path = `${PACKS}/${TIER3B}/versions`;

    const missing = await write(request, headers, 'post', path, {
      effective_from: '01-07-2027',
      change_summary: 'Without the required keys',
      parameters: [PERCENT],
    });
    expect(missing.status()).toBe(422);
    expect(await codeOf(missing)).toBe('regulatory.parameter_required_missing');

    const mismatch = await write(request, headers, 'post', path, {
      effective_from: '01-07-2027',
      change_summary: 'Wrong type',
      parameters: [...REQUIRED, { ...PERCENT, value_type: 'DECIMAL', value: '15' }],
    });
    expect(mismatch.status()).toBe(422);
    expect(await codeOf(mismatch)).toBe('regulatory.parameter_value_type_mismatch');
  });

  test('amends a draft the author owns, and refuses a malformed value on the amendment', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'regulatory-pack-author',
      null,
      IDS.platformOrganisation,
    );
    const created = await write(request, headers, 'post', `${PACKS}/${TIER3B}/versions`, {
      effective_from: '01-07-2027',
      change_summary: 'To amend',
      parameters: SET,
    });
    const draft = (await created.json()) as { id: string };
    const path = `${PACKS}/${TIER3B}/versions/${draft.id}`;

    const amended = await write(request, headers, 'patch', path, {
      parameters: [...REQUIRED, { ...PERCENT, value: '16' }],
    });
    expect(amended.status()).toBe(200);
    expect(await amended.json()).toMatchObject({ id: draft.id, status: 'DRAFT' });

    const malformed = await write(request, headers, 'patch', path, {
      parameters: [...REQUIRED, { ...PERCENT, value: 'sixteen' }],
    });
    expect(malformed.status()).toBe(422);
    expect(await codeOf(malformed)).toBe('regulatory.parameter_value_invalid');
  });

  test('submits a draft for a checker, and refuses a submit of a version already submitted', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'regulatory-pack-author',
      null,
      IDS.platformOrganisation,
    );
    const created = await write(request, headers, 'post', `${PACKS}/${TIER3B}/versions`, {
      effective_from: '01-07-2027',
      change_summary: 'To submit',
      parameters: SET,
    });
    const draft = (await created.json()) as { id: string };
    const path = `${PACKS}/${TIER3B}/versions/${draft.id}`;

    const submitted = await write(request, headers, 'post', `${path}/submit`, {});
    expect(submitted.status()).toBe(200);
    expect(await submitted.json()).toMatchObject({ status: 'PENDING_APPROVAL' });

    const again = await write(request, headers, 'post', `${path}/submit`, {});
    expect(again.status()).toBe(409);
    expect(await codeOf(again)).toBe('regulatory.pack_version_transition_not_allowed');
  });

  test('withdraws a draft with a reason, and refuses a blank reason before it changes the draft', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'regulatory-pack-author',
      null,
      IDS.platformOrganisation,
    );
    const created = await write(request, headers, 'post', `${PACKS}/${TIER3B}/versions`, {
      effective_from: '01-07-2027',
      change_summary: 'To withdraw',
      parameters: SET,
    });
    const draft = (await created.json()) as { id: string };
    const path = `${PACKS}/${TIER3B}/versions/${draft.id}`;

    const blank = await write(request, headers, 'post', `${path}/withdraw`, { reason: '   ' });
    expect(blank.status()).toBe(422);
    expect(await codeOf(blank)).toBe('regulatory.pack_version_reason_required');

    const stillDraft = await request.get(api(path), { headers });
    expect(await stillDraft.json()).toMatchObject({ status: 'DRAFT', status_reason: null });

    const withdrawn = await write(request, headers, 'post', `${path}/withdraw`, {
      reason: 'Superseded by a later draft.',
    });
    expect(withdrawn.status()).toBe(200);
    expect(await withdrawn.json()).toMatchObject({
      status: 'CANCELLED',
      status_reason: 'Superseded by a later draft.',
    });
  });

  test('a checker rejects a pending version with a reason', async ({ request }) => {
    const headers = await contextFor(
      request,
      'regulatory-pack-checker',
      null,
      IDS.platformOrganisation,
    );
    const path = `${PACKS}/${NWDT}/versions/${NWDT_PENDING}`;

    const rejected = await write(request, headers, 'post', `${path}/reject`, {
      reason: 'The licence class does not match the pack.',
    });
    expect(rejected.status()).toBe(200);
    expect(await rejected.json()).toMatchObject({
      status: 'REJECTED',
      status_reason: 'The licence class does not match the pack.',
    });
  });
});
