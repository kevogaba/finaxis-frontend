import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { BackendApiError } from '@/auth/backend-api';
import { PHONE_INVALID } from '@/lib/phone';

const { apiPatch, apiPost, redirect, runServerAction, tenantCodeTaken } = vi.hoisted(() => ({
  apiPost: vi.fn((_path: string, _body: Record<string, unknown>, _key: string) =>
    Promise.resolve<unknown>({}),
  ),
  apiPatch: vi.fn((_path: string, _body: Record<string, unknown>, _key: string) =>
    Promise.resolve<unknown>({}),
  ),
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
  runServerAction: vi.fn(),
  tenantCodeTaken: vi.fn((_code: string, _exceptTenantId?: string) => Promise.resolve(false)),
}));
vi.mock('next/navigation', () => ({ redirect: (to: string) => redirect(to) as unknown }));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (path: string, body: Record<string, unknown>, key: string) => apiPost(path, body, key),
  apiPatch: (path: string, body: Record<string, unknown>, key: string) => apiPatch(path, body, key),
}));
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: (...args: unknown[]) => runServerAction(...args) as unknown,
}));
vi.mock('./tenant-service', () => ({
  tenantCodeTaken: (code: string, exceptTenantId?: string) => tenantCodeTaken(code, exceptTenantId),
}));
// The reserved platform organisation (BG-29), by the id the tests below use for it. The real
// isPlatformOrganisation runs against this env, so the case-insensitive comparison is exercised.
vi.mock('@/config/env.server', () => ({
  serverEnv: { PLATFORM_ORGANISATION_ID: 'abcdef01-2345-4678-89ab-cdef01234567' },
}));

const actions = await import('./tenant-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const TENANT = '16000000-0000-4000-8000-000000000001';
// Lettered, so its upper-case form differs from it (the nil UUID has no letters to change).
const PLATFORM = 'abcdef01-2345-4678-89ab-cdef01234567';
const FIELDS = {
  tenantCode: 'tujenge-traders',
  displayName: 'Tujenge Traders SACCO',
  legalName: '',
  registrationNumber: '',
  countryCode: 'KE',
  baseCurrencyCode: 'KES',
  timezone: 'Africa/Nairobi',
  businessDate: '',
  adminEmail: 'amina@tujenge.example',
  adminUsername: 'amina.otieno',
  adminDisplayName: 'Amina Otieno',
  adminPhone: '+254712000140',
  adminSendApplicationInvite: 'false',
  defaultTimezoneSetting: '',
  auditRetentionDays: '',
  regulatoryPackCode: '',
};
const INSTITUTION = {
  tenant_code: 'tujenge-traders',
  display_name: 'Tujenge Traders SACCO',
  legal_name: null,
  registration_number: null,
  country_code: 'KE',
  base_currency_code: 'KES',
  timezone: 'Africa/Nairobi',
  admin: {
    email: 'amina@tujenge.example',
    username: 'amina.otieno',
    display_name: 'Amina Otieno',
    phone_e164: '+254712000140',
    send_application_invite: false,
  },
};

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  Object.entries(fields).forEach(([name, value]) => {
    data.set(name, value);
  });
  return data;
}

const failure = (code: string) => ({
  ok: false as const,
  formError: 'generic',
  fieldErrors: {},
  code,
  requestId: 'req-1',
});

describe('tenant actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Mirrors runServerAction's contract (lib/api/action-result.ts): its own zod failures become
    // fieldErrors, a thrown BackendApiError becomes a failure carrying its code, and a redirect
    // keeps propagating. runServerAction has its own test.
    runServerAction.mockImplementation(
      async (schema: z.ZodType, formData: FormData, run: (input: unknown) => Promise<unknown>) => {
        const parsed = schema.safeParse(Object.fromEntries(formData));
        if (!parsed.success) {
          return {
            ok: false,
            formError: 'Check the highlighted fields and try again.',
            fieldErrors: Object.fromEntries(
              parsed.error.issues.map((issue) => [issue.path.map(String).join('.'), issue.message]),
            ),
            code: 'validation_failed',
            requestId: null,
          };
        }
        try {
          await run(parsed.data);
        } catch (error) {
          if (!(error instanceof BackendApiError)) throw error;
          return {
            ok: false,
            formError: 'generic',
            fieldErrors: {},
            code: error.code,
            requestId: error.requestId,
          };
        }
        return { ok: true };
      },
    );
  });

  it('creates a draft from an explicit snake_case body and redirects to the record', async () => {
    apiPost.mockResolvedValueOnce({ organisation_id: TENANT, status: 'DRAFT' });

    await expect(
      actions.createTenantDraft(
        null,
        form({
          ...FIELDS,
          idempotencyKey: KEY,
          businessDate: '2026-10-05',
          auditRetentionDays: '3650',
        }),
      ),
    ).rejects.toThrow(`NEXT_REDIRECT:/platform-admin/tenants/${TENANT}`);
    expect(tenantCodeTaken).not.toHaveBeenCalled();
    expect(apiPost).toHaveBeenCalledWith(
      '/api/v1/platform/tenants',
      {
        ...INSTITUTION,
        initial_settings: { audit_retention_days: '3650' },
        business_date: '05-10-2026',
      },
      KEY,
    );
  });

  // The pack is sent only when one was chosen (create) or changed (amend, via changedTenantFields).
  describe('the regulatory pack', () => {
    const PACK = 'KE-SASRA-NWDT';
    const REFUSAL = (code: string) => new BackendApiError(422, { code, requestId: 'req-6' });

    it('sends regulatory_pack_code on create only when a pack was chosen', async () => {
      apiPost.mockResolvedValueOnce({ organisation_id: TENANT, status: 'DRAFT' });
      await expect(
        actions.createTenantDraft(
          null,
          form({ ...FIELDS, regulatoryPackCode: PACK, idempotencyKey: KEY }),
        ),
      ).rejects.toThrow(`NEXT_REDIRECT:/platform-admin/tenants/${TENANT}`);
      expect(apiPost.mock.lastCall?.[1]).toMatchObject({ regulatory_pack_code: PACK });

      apiPost.mockResolvedValueOnce({ organisation_id: TENANT, status: 'DRAFT' });
      await expect(
        actions.createTenantDraft(null, form({ ...FIELDS, idempotencyKey: KEY })),
      ).rejects.toThrow(`NEXT_REDIRECT:/platform-admin/tenants/${TENANT}`);
      expect(apiPost.mock.lastCall?.[1]).not.toHaveProperty('regulatory_pack_code');
    });

    it('sends a changed pack on amend, and nothing when the pack is unchanged', async () => {
      const amend = (fields: Record<string, string>) =>
        actions.amendTenantDraft(
          null,
          form({
            tenantCode: 'tujenge-traders',
            displayName: 'Tujenge Traders SACCO',
            countryCode: 'KE',
            baseCurrencyCode: 'KES',
            timezone: 'Africa/Nairobi',
            ...fields,
            idempotencyKey: KEY,
            tenantId: TENANT,
          }),
        );

      await expect(amend({ regulatoryPackCode: PACK })).rejects.toThrow(
        `NEXT_REDIRECT:/platform-admin/tenants/${TENANT}`,
      );
      expect(apiPatch.mock.lastCall?.[1]).toMatchObject({ regulatory_pack_code: PACK });

      await expect(amend({})).rejects.toThrow(`NEXT_REDIRECT:/platform-admin/tenants/${TENANT}`);
      expect(apiPatch.mock.lastCall?.[1]).not.toHaveProperty('regulatory_pack_code');
    });

    it('names a refused country on the country field, with the BY_CODE text', async () => {
      apiPost.mockRejectedValueOnce(REFUSAL('regulatory.market_not_deployed'));
      expect(
        await actions.createTenantDraft(
          null,
          form({ ...FIELDS, regulatoryPackCode: PACK, idempotencyKey: KEY }),
        ),
      ).toMatchObject({
        ok: false,
        code: 'regulatory.market_not_deployed',
        formError: "This deployment doesn't serve that country.",
        fieldErrors: { countryCode: "This deployment doesn't serve that country." },
      });
    });

    it.each([
      'regulatory.binding_pack_not_found',
      'regulatory.binding_pack_retired',
      'regulatory.binding_market_mismatch',
      'regulatory.binding_pack_change_not_requester',
    ])('returns %s to the pack field on amend', async (code) => {
      apiPatch.mockRejectedValueOnce(REFUSAL(code));
      const result = await actions.amendTenantDraft(
        null,
        form({
          tenantCode: 'tujenge-traders',
          displayName: 'Tujenge Traders SACCO',
          countryCode: 'KE',
          baseCurrencyCode: 'KES',
          timezone: 'Africa/Nairobi',
          regulatoryPackCode: PACK,
          idempotencyKey: KEY,
          tenantId: TENANT,
        }),
      );
      expect(result).toMatchObject({ ok: false, code });
      if (result.ok) throw new Error('expected a refusal');
      expect(result.fieldErrors).toHaveProperty('regulatoryPackCode');
    });

    it('names a refusal that has no field on the form alone', async () => {
      apiPost.mockRejectedValueOnce(REFUSAL('regulatory.binding_checker_is_requester'));
      const result = await actions.createTenantDraft(
        null,
        form({ ...FIELDS, regulatoryPackCode: PACK, idempotencyKey: KEY }),
      );
      // The form-level text is describeProblem's (problem.test.ts); the field stays unnamed.
      expect(result).toMatchObject({ code: 'regulatory.binding_checker_is_requester' });
      expect(result).toHaveProperty('fieldErrors', {});
    });
  });

  describe('a duplicate tenant code (BG-07)', () => {
    const create = () => actions.createTenantDraft(null, form({ ...FIELDS, idempotencyKey: KEY }));
    // The backend's answer to a duplicate code: a 409 with the generic `conflict` code (BG-07).
    const duplicate = () => new BackendApiError(409, { code: 'conflict', requestId: 'req-3' });

    afterEach(() => {
      tenantCodeTaken.mockReset();
    });

    it('replays the create before looking at the directory, so a lost response is not stranded', async () => {
      // The first attempt created the draft but its response was lost. The retry carries the same
      // key, so the backend replays it; the draft's own code must not turn the retry away.
      tenantCodeTaken.mockResolvedValue(true);
      apiPost.mockResolvedValueOnce({ organisation_id: TENANT, status: 'DRAFT' });

      await expect(create()).rejects.toThrow(`NEXT_REDIRECT:/platform-admin/tenants/${TENANT}`);

      expect(tenantCodeTaken).not.toHaveBeenCalled();
      expect(apiPost).toHaveBeenCalledTimes(1);
      expect(apiPost).toHaveBeenCalledWith('/api/v1/platform/tenants', expect.anything(), KEY);
    });

    it('names a taken code, on the code field, when the create fails and the directory holds it', async () => {
      apiPost.mockRejectedValueOnce(duplicate());
      tenantCodeTaken.mockResolvedValueOnce(true);

      expect(await create()).toMatchObject({
        ok: false,
        code: 'tenant_code_taken',
        formError: 'This tenant code is already in use. Choose another.',
        fieldErrors: { tenantCode: 'This code is already in use.' },
      });
      expect(apiPost).toHaveBeenCalledWith('/api/v1/platform/tenants', expect.anything(), KEY);
      // A create has no record of its own to except.
      expect(tenantCodeTaken).toHaveBeenCalledWith('tujenge-traders', undefined);
    });

    it.each([
      ['the directory does not hold the code', () => tenantCodeTaken.mockResolvedValueOnce(false)],
      [
        'the directory cannot be read',
        () => tenantCodeTaken.mockRejectedValueOnce(new Error('socket hang up')),
      ],
    ])('keeps the original failure when %s', async (_name, arrange) => {
      apiPost.mockRejectedValueOnce(duplicate());
      arrange();

      expect(await create()).toEqual({
        ok: false,
        formError: 'generic',
        fieldErrors: {},
        code: 'conflict',
        requestId: 'req-3',
      });
    });

    it.each([
      [422, 'invalid_operation'],
      [409, 'idempotency_key_reused'],
      [403, 'forbidden'],
      // No duplicate is a 500 any more (BG-07).
      [500, 'internal_error'],
      [500, null],
      [502, null],
    ])('does not look at the directory for a %s (%s)', async (status, code) => {
      apiPost.mockRejectedValueOnce(new BackendApiError(status, { code }));

      expect(await create()).toMatchObject({ ok: false, code });
      expect(tenantCodeTaken).not.toHaveBeenCalled();
    });
  });

  it('names the currency and value 422s without echoing the backend', async () => {
    apiPost.mockRejectedValueOnce(
      new BackendApiError(422, { code: 'accounting.currency_invalid', requestId: 'req-2' }),
    );
    expect(
      await actions.createTenantDraft(null, form({ ...FIELDS, idempotencyKey: KEY })),
    ).toMatchObject({
      code: 'accounting.currency_invalid',
      requestId: 'req-2',
      formError: "The platform can't settle in this currency. Choose another base currency.",
      fieldErrors: { baseCurrencyCode: "The platform can't settle in this currency." },
    });

    apiPost.mockRejectedValueOnce(new BackendApiError(422, { code: 'invalid_operation' }));
    expect(
      await actions.createTenantDraft(null, form({ ...FIELDS, idempotencyKey: KEY })),
    ).toMatchObject({
      formError: 'The platform refused a value. Check the timezone and the initial settings.',
    });
  });

  it('names the amend 422s without the settings, which an amend never sends', async () => {
    const amend = () => form({ ...FIELDS, idempotencyKey: KEY, tenantId: TENANT });

    apiPatch.mockRejectedValueOnce(
      new BackendApiError(422, { code: 'accounting.currency_invalid' }),
    );
    expect(await actions.amendTenantDraft(null, amend())).toMatchObject({
      code: 'accounting.currency_invalid',
      formError: "The platform can't settle in this currency. Choose another base currency.",
      fieldErrors: { baseCurrencyCode: "The platform can't settle in this currency." },
    });

    apiPatch.mockRejectedValueOnce(new BackendApiError(422, { code: 'invalid_operation' }));
    expect(await actions.amendTenantDraft(null, amend())).toMatchObject({
      code: 'invalid_operation',
      formError: 'The platform refused a value. Check the timezone and the other details.',
    });
  });

  describe('accounting.currency_invalid', () => {
    const REFUSED = "The platform can't settle in this currency.";
    const refused = () =>
      new BackendApiError(422, { code: 'accounting.currency_invalid', requestId: 'req-2' });

    // No base currency setting is ever sent (it mirrors base_currency_code), so only the
    // institution's currency can be the one refused.
    it('marks the institution currency on create', async () => {
      apiPost.mockRejectedValueOnce(refused());
      const result = await actions.createTenantDraft(
        null,
        form({ ...FIELDS, idempotencyKey: KEY, defaultTimezoneSetting: 'UTC' }),
      );
      expect(result).toMatchObject({
        code: 'accounting.currency_invalid',
        requestId: 'req-2',
        formError: "The platform can't settle in this currency. Choose another base currency.",
      });
      expect(result).toHaveProperty('fieldErrors', { baseCurrencyCode: REFUSED });
    });

    it('marks the institution currency on amend', async () => {
      apiPatch.mockRejectedValueOnce(refused());
      const result = await actions.amendTenantDraft(
        null,
        form({ ...FIELDS, idempotencyKey: KEY, tenantId: TENANT }),
      );
      expect(result).toHaveProperty('fieldErrors', { baseCurrencyCode: REFUSED });
    });
  });

  it('validates on the server too: a bad phone never reaches the backend or the directory', async () => {
    const result = await actions.createTenantDraft(
      null,
      form({ ...FIELDS, idempotencyKey: KEY, adminPhone: '0712000140' }),
    );
    expect(result).toMatchObject({
      ok: false,
      fieldErrors: { adminPhone: PHONE_INVALID },
    });
    expect(tenantCodeTaken).not.toHaveBeenCalled();
    expect(apiPost).not.toHaveBeenCalled();
  });

  // BG-14: the wizard sends what changed (changedTenantFields); an absent field keeps the draft's.
  describe('the amend body', () => {
    const REQUIRED = {
      tenantCode: 'tujenge-traders',
      displayName: 'Tujenge Traders SACCO',
      countryCode: 'KE',
      baseCurrencyCode: 'KES',
      timezone: 'Africa/Nairobi',
    };
    const amend = (fields: Record<string, string>) =>
      actions.amendTenantDraft(
        null,
        form({ ...REQUIRED, ...fields, idempotencyKey: KEY, tenantId: TENANT }),
      );

    it('sends only the five required fields when nothing optional changed, and never settings', async () => {
      await expect(amend({ auditRetentionDays: '3650' })).rejects.toThrow(
        `NEXT_REDIRECT:/platform-admin/tenants/${TENANT}`,
      );
      expect(apiPatch).toHaveBeenCalledWith(
        `/api/v1/platform/tenants/${TENANT}`,
        {
          tenant_code: 'tujenge-traders',
          display_name: 'Tujenge Traders SACCO',
          country_code: 'KE',
          base_currency_code: 'KES',
          timezone: 'Africa/Nairobi',
        },
        KEY,
      );
      expect(tenantCodeTaken).not.toHaveBeenCalled();
    });

    it('sends a changed legal name, a cleared registration number as null, the whole administrator and the business date', async () => {
      await expect(
        amend({
          legalName: ' Tujenge Traders Co-operative Society Ltd ',
          registrationNumber: '',
          businessDate: '2026-10-05',
          adminEmail: 'amina@tujenge.example',
          adminUsername: 'amina.otieno',
          adminDisplayName: 'Amina Otieno',
          adminPhone: '+254712000140',
          adminSendApplicationInvite: 'false',
        }),
      ).rejects.toThrow(`NEXT_REDIRECT:/platform-admin/tenants/${TENANT}`);
      expect(apiPatch).toHaveBeenCalledWith(
        `/api/v1/platform/tenants/${TENANT}`,
        {
          ...INSTITUTION,
          legal_name: 'Tujenge Traders Co-operative Society Ltd',
          registration_number: null,
          business_date: '05-10-2026',
        },
        KEY,
      );
    });

    it('refuses a part of the administrator before any call', async () => {
      expect(await amend({ adminEmail: 'amina@tujenge.example' })).toMatchObject({
        ok: false,
        code: 'validation_failed',
        fieldErrors: { adminEmail: 'Enter the first administrator in full.' },
      });
      expect(apiPatch).not.toHaveBeenCalled();
    });
  });

  describe('an amend 409 (BG-07: no longer a draft, or a code another institution holds)', () => {
    const amend = () =>
      actions.amendTenantDraft(null, form({ ...FIELDS, idempotencyKey: KEY, tenantId: TENANT }));
    const conflict = () => new BackendApiError(409, { code: 'conflict', requestId: 'req-4' });

    afterEach(() => {
      tenantCodeTaken.mockReset();
    });

    it('names a code another institution holds, on the code field, excepting the draft itself', async () => {
      apiPatch.mockRejectedValueOnce(conflict());
      tenantCodeTaken.mockResolvedValueOnce(true);

      expect(await amend()).toMatchObject({
        ok: false,
        code: 'tenant_code_taken',
        formError: 'This tenant code is already in use. Choose another.',
        fieldErrors: { tenantCode: 'This code is already in use.' },
      });
      // The draft's own (unchanged) code matches its own record, so the lookup excepts its id.
      expect(tenantCodeTaken).toHaveBeenCalledWith('tujenge-traders', TENANT);
      expect(apiPatch).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['no other institution holds the code', () => tenantCodeTaken.mockResolvedValueOnce(false)],
      [
        'the directory cannot be read',
        () => tenantCodeTaken.mockRejectedValueOnce(new Error('socket hang up')),
      ],
    ])(
      'keeps only the form-level message when %s: the code field is not marked',
      async (_name, arrange) => {
        apiPatch.mockRejectedValueOnce(conflict());
        arrange();

        expect(await amend()).toEqual({
          ok: false,
          code: 'conflict',
          requestId: 'req-4',
          formError:
            "This draft couldn't be amended. Its tenant code may already be in use, or it may already have been submitted. Refresh and check.",
          fieldErrors: {},
        });
      },
    );

    it.each([
      [422, 'invalid_operation'],
      [403, 'forbidden'],
      [404, 'resource_not_found'],
    ])('does not look at the directory for a %s (%s)', async (status, code) => {
      apiPatch.mockRejectedValueOnce(new BackendApiError(status, { code }));

      expect(await amend()).toMatchObject({ ok: false, code });
      expect(tenantCodeTaken).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['submitTenant', 'submit'],
    ['retryTenantBootstrap', 'bootstrap/retry'],
  ] as const)('%s posts an empty body to …/%s, never a reason', async (name, path) => {
    await actions[name](null, form({ idempotencyKey: KEY, tenantId: TENANT, reason: 'ignored' }));
    expect(apiPost).toHaveBeenCalledWith(`/api/v1/platform/tenants/${TENANT}/${path}`, {}, KEY);
  });

  // Decision Q7 (BG-01): Approve takes an optional remark, sent only when it isn't blank.
  it('approves with the trimmed remark, or {} when it is blank or absent', async () => {
    const path = `/api/v1/platform/tenants/${TENANT}/approve`;
    const base = { idempotencyKey: KEY, tenantId: TENANT };

    await actions.approveTenant(null, form({ ...base, reason: '  KYC pack reviewed  ' }));
    expect(apiPost).toHaveBeenLastCalledWith(path, { reason: 'KYC pack reviewed' }, KEY);
    await actions.approveTenant(null, form({ ...base, reason: '  ' }));
    expect(apiPost).toHaveBeenLastCalledWith(path, {}, KEY);
    await actions.approveTenant(null, form(base));
    expect(apiPost).toHaveBeenLastCalledWith(path, {}, KEY);
    await actions.approveTenant(null, form({ ...base, reason: 'x'.repeat(500) }));
    expect(apiPost).toHaveBeenLastCalledWith(path, { reason: 'x'.repeat(500) }, KEY);
    expect(apiPost).toHaveBeenCalledTimes(4);
  });

  it('refuses an approval remark over 500 characters as a field error, before any call', async () => {
    expect(
      await actions.approveTenant(
        null,
        form({ idempotencyKey: KEY, tenantId: TENANT, reason: 'x'.repeat(501) }),
      ),
    ).toMatchObject({
      ok: false,
      code: 'validation_failed',
      fieldErrors: { reason: 'Keep the remark to 500 characters or fewer.' },
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('retries an approval with the minted key and the same remark', async () => {
    const fields = { idempotencyKey: KEY, tenantId: TENANT, reason: 'KYC pack reviewed' };
    await actions.approveTenant(null, form(fields));
    await actions.approveTenant(null, form(fields));
    expect(apiPost.mock.calls.map(([, body, key]) => [body, key])).toEqual([
      [{ reason: 'KYC pack reviewed' }, KEY],
      [{ reason: 'KYC pack reviewed' }, KEY],
    ]);
  });

  // Platform #181 (BG-01): Return for changes takes a required reason of 3–500 characters.
  describe('returnTenant', () => {
    const path = `/api/v1/platform/tenants/${TENANT}/return`;
    const base = { idempotencyKey: KEY, tenantId: TENANT };

    it('posts the trimmed reason with the minted key, and the same on a retry', async () => {
      const fields = { ...base, reason: '  Attach the registration certificate  ' };
      await actions.returnTenant(null, form(fields));
      await actions.returnTenant(null, form(fields));
      expect(apiPost.mock.calls).toEqual([
        [path, { reason: 'Attach the registration certificate' }, KEY],
        [path, { reason: 'Attach the registration certificate' }, KEY],
      ]);
    });

    it.each([
      ['', 'Give a reason of at least 3 characters.'],
      [' ab ', 'Give a reason of at least 3 characters.'],
      ['x'.repeat(501), 'Keep the reason under 500 characters.'],
    ])('refuses the reason %j as a field error, before any call', async (reason, message) => {
      expect(await actions.returnTenant(null, form({ ...base, reason }))).toMatchObject({
        ok: false,
        code: 'validation_failed',
        fieldErrors: { reason: message },
      });
      expect(apiPost).not.toHaveBeenCalled();
    });

    it('names a request decided or returned elsewhere (the 409), without the backend text', async () => {
      runServerAction.mockResolvedValueOnce(failure('conflict'));
      expect(await actions.returnTenant(null, form(base))).toEqual({
        ...failure('conflict'),
        formError:
          "This request isn't waiting for approval any more: it was decided or returned elsewhere. Refresh to see where it stands.",
      });
    });

    it('leaves its maker refusal to its own words (BG-08)', async () => {
      runServerAction.mockResolvedValueOnce(failure('lifecycle.approver_is_tenant_maker'));
      expect(await actions.returnTenant(null, form(base))).toEqual(
        failure('lifecycle.approver_is_tenant_maker'),
      );
    });
  });

  it('explains an approve 403 as a missing permission only (BG-08)', async () => {
    runServerAction.mockResolvedValueOnce(failure('forbidden'));
    expect(await actions.approveTenant(null, form({}))).toEqual({
      ...failure('forbidden'),
      formError: "You can't approve this institution. Your role doesn't allow it.",
    });
  });

  it.each([
    ['approveTenant', 'lifecycle.approver_is_tenant_maker'],
    ['approveTenant', 'lifecycle.approver_is_tenant_modifier'],
    ['approveTenant', 'lifecycle.approver_is_initial_administrator'],
    ['rejectTenant', 'lifecycle.approver_is_tenant_maker'],
    ['rejectTenant', 'lifecycle.approver_is_tenant_modifier'],
  ] as const)('%s leaves the named %s refusal to its own words (BG-08)', async (name, code) => {
    runServerAction.mockResolvedValueOnce(failure(code));
    expect(await actions[name](null, form({}))).toEqual(failure(code));
  });

  it.each([
    ['submitTenant', "This draft couldn't be submitted."],
    ['rejectTenant', "This request can't be rejected any more."],
    ['reactivateTenant', "This institution couldn't be reactivated."],
    ['retryTenantBootstrap', "The bootstrap isn't in a failed state any more."],
  ] as const)('names the %s 409 and hedges it', async (name, message) => {
    runServerAction.mockResolvedValueOnce(failure('conflict'));
    expect(await actions[name](null, form({}))).toMatchObject({
      code: 'conflict',
      formError: expect.stringContaining(message) as unknown,
    });
  });

  it.each(['rejectTenant', 'suspendTenant'] as const)(
    '%s requires a reason of 3–500 characters before calling the backend',
    async (name) => {
      expect(
        await actions[name](null, form({ idempotencyKey: KEY, tenantId: TENANT, reason: 'ab' })),
      ).toMatchObject({
        ok: false,
        fieldErrors: { reason: 'Give a reason of at least 3 characters.' },
      });
      expect(apiPost).not.toHaveBeenCalled();

      await actions[name](
        null,
        form({ idempotencyKey: KEY, tenantId: TENANT, reason: ' Compliance review ' }),
      );
      expect(apiPost).toHaveBeenCalledWith(
        expect.stringMatching(new RegExp(`/tenants/${TENANT}/(reject|suspend)$`)),
        { reason: 'Compliance review' },
        KEY,
      );
    },
  );

  it('reactivates with {} or {reason}', async () => {
    await actions.reactivateTenant(
      null,
      form({ idempotencyKey: KEY, tenantId: TENANT, reason: ' ' }),
    );
    expect(apiPost).toHaveBeenLastCalledWith(
      `/api/v1/platform/tenants/${TENANT}/reactivate`,
      {},
      KEY,
    );
    await actions.reactivateTenant(
      null,
      form({ idempotencyKey: KEY, tenantId: TENANT, reason: 'Review closed' }),
    );
    expect(apiPost).toHaveBeenLastCalledWith(
      `/api/v1/platform/tenants/${TENANT}/reactivate`,
      { reason: 'Review closed' },
      KEY,
    );
  });

  it('deprovisions only when the typed code matches the tenant code (CRITICAL)', async () => {
    const base = {
      idempotencyKey: KEY,
      tenantId: TENANT,
      tenantCode: 'kilimo-bora',
      reason: 'Merged into Harambee',
    };
    expect(
      await actions.deprovisionTenant(null, form({ ...base, confirmCode: 'kilimo' })),
    ).toMatchObject({
      ok: false,
      fieldErrors: { confirmCode: 'Type the tenant code exactly as shown.' },
    });
    expect(apiPost).not.toHaveBeenCalled();

    await actions.deprovisionTenant(null, form({ ...base, confirmCode: ' kilimo-bora ' }));
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/platform/tenants/${TENANT}/deprovision`,
      { reason: 'Merged into Harambee' },
      KEY,
    );
  });

  it('refuses a deprovision whose tenant code and typed code are both empty', async () => {
    const result = await actions.deprovisionTenant(
      null,
      form({
        idempotencyKey: KEY,
        tenantId: TENANT,
        tenantCode: '',
        confirmCode: '',
        reason: 'Merged into Harambee',
      }),
    );
    expect(result).toMatchObject({ ok: false, code: 'validation_failed' });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it.each([
    'submitTenant',
    'approveTenant',
    'returnTenant',
    'rejectTenant',
    'suspendTenant',
    'reactivateTenant',
    'deprovisionTenant',
    'retryTenantBootstrap',
  ] as const)(
    "%s refuses the platform organisation's id, in any letter case, before any backend call",
    async (name) => {
      for (const id of [PLATFORM, PLATFORM.toUpperCase()]) {
        const result = await actions[name](
          null,
          form({
            idempotencyKey: KEY,
            tenantId: id,
            reason: 'Compliance review',
            tenantCode: 'platform',
            confirmCode: 'platform',
          }),
        );
        expect(result).toMatchObject({
          ok: false,
          code: 'validation_failed',
          fieldErrors: { tenantId: 'Choose an institution.' },
        });
      }
      expect(apiPost).not.toHaveBeenCalled();
    },
  );

  it.each([PLATFORM, PLATFORM.toUpperCase()])(
    "refuses to amend the platform organisation's id (%s) before any backend call",
    async (id) => {
      const result = await actions.amendTenantDraft(
        null,
        form({ ...FIELDS, idempotencyKey: KEY, tenantId: id }),
      );
      expect(result).toMatchObject({
        ok: false,
        code: 'validation_failed',
        fieldErrors: { tenantId: 'Choose an institution.' },
      });
      expect(apiPatch).not.toHaveBeenCalled();
    },
  );

  it.each(['../x', 'not-a-uuid', ''])(
    'refuses a malformed tenant id (%j) before any backend call',
    async (id) => {
      const lifecycle = await actions.submitTenant(
        null,
        form({ idempotencyKey: KEY, tenantId: id }),
      );
      expect(lifecycle).toMatchObject({
        ok: false,
        code: 'validation_failed',
        fieldErrors: { tenantId: 'Choose an institution.' },
      });
      const amend = await actions.amendTenantDraft(
        null,
        form({ ...FIELDS, idempotencyKey: KEY, tenantId: id }),
      );
      expect(amend).toMatchObject({
        ok: false,
        code: 'validation_failed',
        fieldErrors: { tenantId: 'Choose an institution.' },
      });
      expect(apiPost).not.toHaveBeenCalled();
      expect(apiPatch).not.toHaveBeenCalled();
    },
  );
});
