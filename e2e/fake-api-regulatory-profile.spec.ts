import { expect, test } from '@playwright/test';
import { IDS } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const PATH = '/tenant/regulatory-profile';

test.describe('fake API regulatory profile (platform ADR 0060 W2, W3, W7)', () => {
  test('answers a bound tenant with its pack, version 1 and the stored parameters in key order', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'default', null);
    const response = await request.get(api(PATH), { headers });

    expect(response.status()).toBe(200);
    const body = (await response.json()) as {
      parameters: { parameter_key: string }[];
    } & Record<string, unknown>;
    expect(body).toMatchObject({
      organisation_id: IDS.greenfield,
      business_date: '07-09-2026',
      market_code: 'KE',
      pack: {
        code: 'KE-SASRA-NWDT',
        name: 'Kenya specified non-deposit-taking Sacco societies (LN 82 of 2020)',
        regulator: 'SASRA',
        licence_class: 'NWDT',
      },
      version: {
        version_number: 1,
        effective_from: '01-01-2026',
        effective_to: '31-12-2026',
      },
      supported_languages: ['en'],
      default_language: 'en',
    });
    // The version's stored keys, each once, by key; no weekend days before 2027.
    const keys = body.parameters.map((parameter) => parameter.parameter_key);
    expect(keys).toEqual([...keys].sort());
    expect(keys).toHaveLength(10);
    expect(keys).not.toContain('weekend_days');
    expect(body.parameters[0]).toEqual({
      parameter_key: 'default_language',
      value_type: 'LANGUAGE',
      value: 'en',
      source_citation: 'ADR 0060 W7',
    });
  });

  test('answers the version in force on a later business date, open-ended, with its weekend days', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'regulatory-2027', null);
    const body = (await (await request.get(api(PATH), { headers })).json()) as {
      business_date: string;
      version: { version_number: number; effective_from: string; effective_to: string | null };
      parameters: { parameter_key: string; value: unknown; source_citation: string }[];
    };

    expect(body.business_date).toBe('15-03-2027');
    expect(body.version).toEqual({
      id: '18000000-0000-4000-8000-000000000201',
      version_number: 2,
      effective_from: '01-01-2027',
      effective_to: null,
    });
    expect(body.parameters).toHaveLength(11);
    expect(body.parameters.find((parameter) => parameter.parameter_key === 'weekend_days')).toEqual(
      {
        parameter_key: 'weekend_days',
        value_type: 'ENUM',
        value: ['SATURDAY', 'SUNDAY'],
        source_citation: 'ADR 0060 Q16',
      },
    );
  });

  test('refuses an unbound tenant 409 regulatory.binding_missing, never with nulls', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'regulatory-unbound', null);
    const response = await request.get(api(PATH), { headers });

    expect(response.status()).toBe(409);
    expect(await response.json()).toMatchObject({
      code: 'regulatory.binding_missing',
      detail: 'The organisation has no regulatory pack binding in force on the business date.',
    });
  });

  test('refuses a token without regulatory_policy.view 403 with the unnamed detail, no read', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'regulatory-denied', null);
    const response = await request.get(api(PATH), { headers });

    // The platform's @PreAuthorize refuses before the service runs, so the detail names nothing.
    expect(response.status()).toBe(403);
    const body = await response.json();
    expect(body).toMatchObject({
      code: 'forbidden',
      detail: 'You are not permitted to perform this action.',
    });
    expect(JSON.stringify(body)).not.toContain('regulatory_policy.view');
  });

  test('checks the authority before the tenant context: a platform caller without it gets the unnamed 403', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'platform-operator', null, IDS.platformOrganisation);
    const response = await request.get(api(PATH), { headers });

    expect(response.status()).toBe(403);
    expect(await response.json()).toMatchObject({
      code: 'forbidden',
      detail: 'You are not permitted to perform this action.',
    });
  });

  test('refuses the platform context 403 tenant_context_required once it holds the authority', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'regulatory-platform',
      null,
      IDS.platformOrganisation,
    );
    const response = await request.get(api(PATH), { headers });

    expect(response.status()).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'tenant_context_required' });
  });

  test('answers 409 regulatory.binding_missing when the tenant has no business date', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'regulatory-no-business-date', null);
    const response = await request.get(api(PATH), { headers });

    expect(response.status()).toBe(409);
    expect(await response.json()).toMatchObject({
      code: 'regulatory.binding_missing',
      detail: 'The organisation has no regulatory pack binding in force on the business date.',
    });
  });
});
