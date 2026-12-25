import { afterEach, describe, expect, it, vi } from 'vitest';
import { BOOTSTRAP_STATUSES } from './tenant-contract';
import {
  tenantActions,
  TENANT_MAKER_NOTE,
  TENANT_PACK_REQUIRED,
  bootstrapStatusLabel,
  canRetryBootstrap,
  changedTenantFields,
  countryLabel,
  countryName,
  currencyLabel,
  EMPTY_TENANT_DRAFT,
  initialSettings,
  provisioningTimeline,
  tenantAmendBody,
  tenantAmendDefaults,
  tenantAmendSchema,
  tenantDraftBody,
  tenantDraftSchema,
  tenantFormOptions,
  type TenantDraftValues,
} from './tenant-rules';
import { PHONE_INVALID } from '@/lib/phone';

const EVERY_CODE = {
  permissions: [
    'tenant.view',
    'tenant.update_draft',
    'tenant.submit_for_approval',
    'tenant.approve',
    'tenant.reject',
    'tenant.suspend',
    'tenant.reactivate',
    'tenant.deprovision',
    'tenant.bootstrap_retry',
  ],
};

const ME = 'a1000000-0000-4000-8000-0000000000aa';
const OTHER = 'b2000000-0000-4000-8000-0000000000bb';
const actor = (id: string) => ({ id, displayName: null });

type Gate = Parameters<typeof tenantActions>[0];
const tenant = (overrides: Partial<Gate>): Gate => ({
  status: 'DRAFT',
  requestedBy: null,
  submittedBy: null,
  regulatoryPackCode: 'KE-SASRA-NWDT',
  ...overrides,
});
const open = (overrides: Partial<Gate>, ...permissions: string[]) =>
  tenantActions(tenant(overrides), { permissions }, ME).actions;

const VALID: TenantDraftValues = {
  ...EMPTY_TENANT_DRAFT,
  tenantCode: 'tujenge-traders',
  displayName: 'Tujenge Traders SACCO',
  countryCode: 'KE',
  baseCurrencyCode: 'KES',
  timezone: 'Africa/Nairobi',
  adminEmail: 'amina@tujenge.example',
  adminUsername: 'amina.otieno',
  adminDisplayName: 'Amina Otieno',
  adminPhone: '+254712000140',
};

describe('tenant lifecycle availability', () => {
  it.each([
    ['DRAFT', ['submit', 'amend']],
    ['PENDING_APPROVAL', ['approve', 'return', 'reject']],
    ['ACTIVE', ['suspend', 'deprovision']],
    ['SUSPENDED', ['reactivate', 'deprovision']],
    ['PROVISIONING', []],
    ['DEPROVISIONING', []],
    ['DEPROVISIONED', []],
    ['REJECTED', []],
    ['ARCHIVED', []],
  ] as const)('offers %s → %j with every code', (status, expected) => {
    expect(tenantActions(tenant({ status }), EVERY_CODE, ME)).toEqual({
      actions: expected,
      note: null,
    });
  });

  it("needs each action's own code, and offers nothing without the tenant.view read-back (BG-31)", () => {
    expect(open({ status: 'ACTIVE' }, 'tenant.view', 'tenant.suspend')).toEqual(['suspend']);
    expect(open({ status: 'PENDING_APPROVAL' }, 'tenant.approve', 'tenant.reject')).toEqual([]);
  });

  // Platform #181 (BG-01): returning for changes is a checker's call on tenant.reject.
  it('offers Return for changes with tenant.reject, beside Reject, and never with approve alone', () => {
    const pending = { status: 'PENDING_APPROVAL' } as const;
    expect(open(pending, 'tenant.view', 'tenant.reject')).toEqual(['return', 'reject']);
    expect(open(pending, 'tenant.view', 'tenant.approve')).toEqual(['approve']);
  });

  // BG-08 (TenantCheckerRule): its requester and its submitter never decide it; no switch applies.
  describe('the makers of a request', () => {
    const pending = (makers: Partial<Gate>) => tenant({ status: 'PENDING_APPROVAL', ...makers });

    it.each([
      ['its requester', { requestedBy: actor(ME), submittedBy: actor(OTHER) }],
      ['its submitter, in any case', { requestedBy: null, submittedBy: actor(ME.toUpperCase()) }],
    ])(
      'get no Approve, Return for changes or Reject, and are told who decides: %s',
      (_case, makers) => {
        expect(tenantActions(pending(makers), EVERY_CODE, ME)).toEqual({
          actions: [],
          note: TENANT_MAKER_NOTE,
        });
        expect(TENANT_MAKER_NOTE).toBe(
          'You requested or submitted this institution, so another platform administrator must decide it.',
        );
      },
    );

    it('are told nothing when they could not decide it anyway', () => {
      const viewer = { permissions: ['tenant.view'] };
      expect(tenantActions(pending({ requestedBy: actor(ME) }), viewer, ME)).toEqual({
        actions: [],
        note: null,
      });
    });

    it('leave the decisions open to anyone else and to an unknown caller, and keep every other action', () => {
      const decisions = { actions: ['approve', 'return', 'reject'], note: null };
      expect(tenantActions(pending({ requestedBy: actor(OTHER) }), EVERY_CODE, ME)).toEqual(
        decisions,
      );
      expect(tenantActions(pending({ requestedBy: actor(ME) }), EVERY_CODE, null)).toEqual(
        decisions,
      );
      const mine = { requestedBy: actor(ME), submittedBy: actor(ME) };
      expect(tenantActions(tenant({ ...mine, status: 'DRAFT' }), EVERY_CODE, ME)).toEqual({
        actions: ['submit', 'amend'],
        note: null,
      });
      expect(tenantActions(tenant({ ...mine, status: 'ACTIVE' }), EVERY_CODE, ME)).toEqual({
        actions: ['suspend', 'deprovision'],
        note: null,
      });
    });
  });

  // A DRAFT with no regulatory pack cannot be submitted (the platform's binding_required refusal).
  it('offers no Submit on a draft with no regulatory pack, and says to add one', () => {
    for (const regulatoryPackCode of [null, '']) {
      expect(
        tenantActions(tenant({ status: 'DRAFT', regulatoryPackCode }), EVERY_CODE, ME),
      ).toEqual({
        actions: ['amend'],
        note: TENANT_PACK_REQUIRED,
      });
    }
    expect(TENANT_PACK_REQUIRED).toBe('Add a regulatory pack before submitting.');
    // Any other status, or a holder who could not submit it, hears nothing of it.
    expect(
      tenantActions(tenant({ status: 'ACTIVE', regulatoryPackCode: null }), EVERY_CODE, ME).note,
    ).toBeNull();
    expect(
      tenantActions(
        tenant({ status: 'DRAFT', regulatoryPackCode: null }),
        { permissions: ['tenant.view', 'tenant.update_draft'] },
        ME,
      ),
    ).toEqual({ actions: ['amend'], note: null });
  });

  it('offers a bootstrap retry only for a FAILED bootstrap, with both codes', () => {
    expect(canRetryBootstrap('FAILED', EVERY_CODE)).toBe(true);
    expect(canRetryBootstrap('QUEUED', EVERY_CODE)).toBe(false);
    expect(canRetryBootstrap(null, EVERY_CODE)).toBe(false);
    expect(canRetryBootstrap('FAILED', { permissions: ['tenant.bootstrap_retry'] })).toBe(false);
    expect(canRetryBootstrap('FAILED', { permissions: ['tenant.view'] })).toBe(false);
  });
});

describe('provisioningTimeline', () => {
  const chips = (...args: Parameters<typeof provisioningTimeline>) =>
    provisioningTimeline(...args)?.map((step) => step.state.label);

  it("isn't tracked without a bootstrap record", () => {
    expect(provisioningTimeline('ACTIVE', null)).toBeNull();
  });

  it.each([
    ['DRAFT', 'DRAFT', ['Done', 'Waiting', 'Not started', 'Not started']],
    ['PENDING_APPROVAL', 'PENDING_ACTIVATION', ['Done', 'Done', 'Waiting', 'Not started']],
    ['ACTIVE', 'QUEUED', ['Done', 'Done', 'Done', 'In progress']],
    ['ACTIVE', 'PROVISIONING_IDENTITY', ['Done', 'Done', 'Done', 'In progress']],
    ['ACTIVE', 'COMPLETED', ['Done', 'Done', 'Done', 'Done']],
    // FAILED is the first administrator's own provisioning failure (BG-24 closed: an invitee's no
    // longer overwrites COMPLETED), so the retry the timeline offers is trustworthy.
    ['ACTIVE', 'FAILED', ['Done', 'Done', 'Done', 'Failed']],
    ['REJECTED', 'DRAFT', ['Done', 'Done', 'Rejected', 'Not started']],
  ] as const)('%s with a %s bootstrap reads %j', (status, bootstrap, expected) => {
    expect(chips(status, bootstrap)).toEqual(expected);
  });

  it('tones each state, and says why a rejected request stopped', () => {
    const rejected = provisioningTimeline('REJECTED', 'DRAFT') ?? [];
    expect(rejected[2]).toEqual({
      label: 'Approved',
      detail: 'Rejected. A rejected request is final, and its tenant code stays taken.',
      state: { label: 'Rejected', tone: 'error' },
    });
    expect(provisioningTimeline('ACTIVE', 'COMPLETED')?.[0]?.state.tone).toBe('success');
    expect(provisioningTimeline('DRAFT', 'DRAFT')?.[3]?.state.tone).toBe('default');
  });
});

describe('bootstrapStatusLabel', () => {
  it('words every bootstrap status', () => {
    expect(BOOTSTRAP_STATUSES.map(bootstrapStatusLabel)).toEqual([
      'Not started',
      'Pending approval',
      'Queued',
      'Setting up the first administrator',
      'Completed',
      'Failed',
    ]);
  });
});

describe('country, currency and timezone choices', () => {
  it('names a country and a currency in English, falling back to the code', () => {
    expect(countryName('KE')).toBe('Kenya');
    // Not a region subtag: Intl throws, and the code stays.
    expect(countryName('KEN')).toBe('KEN');
    expect(currencyLabel('KES')).toBe('KES · Kenyan Shilling');
    expect(currencyLabel('K')).toBe('K');
  });

  it('writes a country as its code, then its name, like a currency', () => {
    expect(countryLabel('KE')).toBe('KE · Kenya');
    expect(countryLabel('UG')).toBe('UG · Uganda');
  });

  it('lists every nameable country by name, every currency and every zone', () => {
    const options = tenantFormOptions();
    const labels = options.countries.map((option) => option.label);
    expect(options.countries).toContainEqual({ value: 'KE', label: 'Kenya' });
    expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b)));
    expect(options.currencies).toContainEqual({ value: 'KES', label: 'KES · Kenyan Shilling' });
    expect(options.timeZones).toContainEqual({ value: 'Africa/Nairobi', label: 'Africa/Nairobi' });
  });

  it('lists each country name once', () => {
    const labels = tenantFormOptions().countries.map((option) => option.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('leaves out withdrawn codes and pseudo or supranational regions', () => {
    const codes = tenantFormOptions().countries.map((option) => option.value);
    for (const code of ['DD', 'UK', 'XA', 'ZZ', 'EU']) expect(codes).not.toContain(code);
  });

  it('names Germany by its current code only', () => {
    expect(tenantFormOptions().countries.filter((option) => option.label === 'Germany')).toEqual([
      { value: 'DE', label: 'Germany' },
    ]);
  });

  it('still offers a withdrawn country code that is stored, so amend shows it', () => {
    const options = tenantFormOptions({
      countryCode: 'DD',
      baseCurrencyCode: 'KES',
      timezone: 'Africa/Nairobi',
    });
    expect(options.countries[0]).toEqual({ value: 'DD', label: 'DD' });
  });

  it('puts a stored value the runtime does not list first, so amend still shows it', () => {
    const options = tenantFormOptions({
      countryCode: 'KEN',
      baseCurrencyCode: 'KES',
      timezone: 'Mars/Olympus',
    });
    expect(options.countries[0]).toEqual({ value: 'KEN', label: 'KEN' });
    expect(options.currencies.filter((option) => option.value === 'KES')).toHaveLength(1);
    expect(options.timeZones[0]).toEqual({ value: 'Mars/Olympus', label: 'Mars/Olympus' });
  });

  describe('UTC', () => {
    const zones = (current?: { timezone: string }) =>
      tenantFormOptions(current && { countryCode: 'KE', baseCurrencyCode: 'KES', ...current })
        .timeZones;

    afterEach(() => {
      vi.restoreAllMocks();
    });

    // Intl.supportedValuesOf('timeZone') lists neither, though isTimeZone and the backend accept both.
    it('offers UTC and Etc/UTC, once each, in the sorted list', () => {
      const values = zones().map((option) => option.value);
      expect(values).toContain('UTC');
      expect(values).toContain('Etc/UTC');
      expect(new Set(values).size).toBe(values.length);
      expect(values).toEqual([...values].sort());
      expect(zones()).toContainEqual({ value: 'UTC', label: 'UTC' });
      expect(zones()).toContainEqual({ value: 'Etc/UTC', label: 'Etc/UTC' });
    });

    it('does not repeat a zone the runtime list already holds', () => {
      vi.spyOn(Intl, 'supportedValuesOf').mockImplementation((key) =>
        key === 'timeZone' ? ['Africa/Nairobi', 'UTC'] : ['KES'],
      );
      expect(zones().map((option) => option.value)).toEqual(['Africa/Nairobi', 'Etc/UTC', 'UTC']);
    });

    it('lists a stored UTC once, in place', () => {
      const values = zones({ timezone: 'UTC' }).map((option) => option.value);
      expect(values.filter((value) => value === 'UTC')).toHaveLength(1);
      expect(values).toEqual([...values].sort());
    });
  });
});

describe('tenantDraftSchema', () => {
  it('accepts a complete draft with every optional field left empty', () => {
    expect(tenantDraftSchema.safeParse(VALID).success).toBe(true);
  });

  // TimeZoneRule accepts the JDK's aliases and legacy ids, which Intl's own list leaves out: a draft
  // stored with one can still be amended.
  it.each(['US/Eastern', 'Asia/Calcutta', 'SystemV/EST5EDT'])(
    'accepts the stored alias zone %s, as institution zone and setting',
    (zone) => {
      expect(tenantAmendSchema.safeParse({ ...VALID, timezone: zone }).success).toBe(true);
      expect(
        tenantDraftSchema.safeParse({ ...VALID, timezone: zone, defaultTimezoneSetting: zone })
          .success,
      ).toBe(true);
    },
  );

  it.each([
    ['tenantCode', 'Tujenge Traders', 'Use 3–32 lowercase letters, digits or hyphens.'],
    ['displayName', 'T', 'Enter a name of at least 2 characters.'],
    ['countryCode', '', 'Choose a country.'],
    ['baseCurrencyCode', 'KE', 'Choose a currency.'],
    ['timezone', 'Mars/Olympus', 'Choose a timezone.'],
    // The platform refuses a raw offset (TimeZoneRule, #276).
    ['timezone', '+03:00', 'Choose a timezone.'],
    ['adminEmail', 'amina', 'Enter a valid email address.'],
    ['adminUsername', 'am', 'Use 3–50 letters, digits, dots, underscores or hyphens.'],
    // Required by the backend although it is typed nullable (spec §11.1).
    ['adminPhone', '', PHONE_INVALID],
    ['businessDate', '2026-02-30', 'Choose a valid date.'],
    ['defaultTimezoneSetting', 'Mars/Olympus', 'Choose a timezone.'],
    ['defaultTimezoneSetting', '+03:00', 'Choose a timezone.'],
    // The platform bounds retention to 2555–36500 days (TenantSettingCatalog, #278).
    ['auditRetentionDays', '-1', 'Enter 2555 to 36500 days.'],
    ['auditRetentionDays', '365', 'Enter 2555 to 36500 days.'],
    ['auditRetentionDays', '2554', 'Enter 2555 to 36500 days.'],
    ['auditRetentionDays', '36501', 'Enter 2555 to 36500 days.'],
    ['auditRetentionDays', '3000.5', 'Enter 2555 to 36500 days.'],
  ] as const)('rejects %s = %j with its own message', (field, value, message) => {
    const result = tenantDraftSchema.safeParse({ ...VALID, [field]: value });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({ path: [field], message });
  });
});

describe('the draft body', () => {
  it('builds the snake_case institution and administrator field by field, nulling blank optionals', () => {
    expect(
      tenantDraftBody({
        ...VALID,
        legalName: 'Tujenge Traders Co-operative Society Ltd',
        adminSendApplicationInvite: 'true',
      }),
    ).toEqual({
      tenant_code: 'tujenge-traders',
      display_name: 'Tujenge Traders SACCO',
      legal_name: 'Tujenge Traders Co-operative Society Ltd',
      registration_number: null,
      country_code: 'KE',
      base_currency_code: 'KES',
      timezone: 'Africa/Nairobi',
      admin: {
        email: 'amina@tujenge.example',
        username: 'amina.otieno',
        display_name: 'Amina Otieno',
        phone_e164: '+254712000140',
        send_application_invite: true,
      },
    });
  });

  it('accepts retention at both bounds', () => {
    for (const days of ['2555', '36500', ' 3650 ']) {
      expect(tenantDraftSchema.safeParse({ ...VALID, auditRetentionDays: days }).success).toBe(
        true,
      );
    }
  });

  // base_currency mirrors base_currency_code, so it is never sent (a different one is a 422).
  it('sends only the catalogue settings that were filled in, as strings, never base_currency', () => {
    expect(initialSettings(VALID)).toEqual({});
    expect(
      initialSettings({
        ...VALID,
        defaultTimezoneSetting: 'Africa/Nairobi',
        auditRetentionDays: '03650',
      }),
    ).toEqual({ default_timezone: 'Africa/Nairobi', audit_retention_days: '3650' });
    expect(Object.keys(EMPTY_TENANT_DRAFT)).not.toContain('baseCurrencySetting');
  });
});

// BG-14: amend starts from the draft as the platform returns it and sends only what changed.
describe('the amend', () => {
  const RECORD = {
    tenantCode: 'umoja-teachers',
    displayName: 'Umoja Teachers SACCO',
    legalName: 'Umoja Teachers Co-operative Society Ltd',
    registrationNumber: null,
    countryCode: 'KE',
    baseCurrencyCode: 'KES',
    timezone: 'Africa/Nairobi',
    regulatoryPackCode: 'KE-SASRA-NWDT',
    admin: {
      email: 'amina@umoja.example',
      username: 'amina.otieno',
      displayName: 'Amina Otieno',
      phoneE164: '+254712000140',
      sendApplicationInvite: true,
    },
  };
  const STORED = tenantAmendDefaults(RECORD);
  const REQUIRED = {
    tenantCode: 'umoja-teachers',
    displayName: 'Umoja Teachers SACCO',
    countryCode: 'KE',
    baseCurrencyCode: 'KES',
    timezone: 'Africa/Nairobi',
  };
  const ADMIN = {
    adminEmail: 'amina@umoja.example',
    adminUsername: 'amina.otieno',
    adminDisplayName: 'Amina Otieno',
    adminPhone: '+254712000140',
    adminSendApplicationInvite: 'true',
  };

  it('pre-fills the wizard from the detail, its first administrator included', () => {
    expect(STORED).toEqual({
      ...EMPTY_TENANT_DRAFT,
      ...REQUIRED,
      legalName: 'Umoja Teachers Co-operative Society Ltd',
      registrationNumber: '',
      regulatoryPackCode: 'KE-SASRA-NWDT',
      ...ADMIN,
    });
  });

  it('starts the pack empty when the institution has none', () => {
    expect(tenantAmendDefaults({ ...RECORD, regulatoryPackCode: null })).toMatchObject({
      regulatoryPackCode: '',
    });
  });

  it('sends a changed regulatory pack, and never an empty one (a pack cannot be cleared)', () => {
    expect(
      changedTenantFields(STORED, { ...STORED, regulatoryPackCode: 'TZ-TCDC-TIER3A' }),
    ).toEqual({ ...REQUIRED, regulatoryPackCode: 'TZ-TCDC-TIER3A' });
    expect(changedTenantFields(STORED, { ...STORED, regulatoryPackCode: '' })).toEqual(REQUIRED);
    expect(
      changedTenantFields(
        { ...STORED, regulatoryPackCode: '' },
        { ...STORED, regulatoryPackCode: '' },
      ),
    ).toEqual(REQUIRED);
  });

  it('starts the administrator empty when the detail has none, and a missing phone empty', () => {
    expect(tenantAmendDefaults({ ...RECORD, admin: null })).toMatchObject({
      adminEmail: '',
      adminPhone: '',
      adminSendApplicationInvite: 'false',
    });
    expect(
      tenantAmendDefaults({ ...RECORD, admin: { ...RECORD.admin, phoneE164: null } }),
    ).toMatchObject({ adminEmail: 'amina@umoja.example', adminPhone: '' });
  });

  it('sends only the required fields when nothing optional changed', () => {
    expect(changedTenantFields(STORED, STORED)).toEqual(REQUIRED);
  });

  it('sends a changed legal identity, a cleared one as empty, and an entered business date', () => {
    expect(
      changedTenantFields(STORED, {
        ...STORED,
        legalName: '',
        registrationNumber: 'CS/2019/0042',
        businessDate: '2026-10-05',
      }),
    ).toEqual({
      ...REQUIRED,
      legalName: '',
      registrationNumber: 'CS/2019/0042',
      businessDate: '2026-10-05',
    });
  });

  it('sends the whole administrator when any of its fields changed, the invite flag included', () => {
    expect(changedTenantFields(STORED, { ...STORED, adminPhone: '+254712000141' })).toEqual({
      ...REQUIRED,
      ...ADMIN,
      adminPhone: '+254712000141',
    });
    expect(changedTenantFields(STORED, { ...STORED, adminSendApplicationInvite: 'false' })).toEqual(
      { ...REQUIRED, ...ADMIN, adminSendApplicationInvite: 'false' },
    );
  });

  it('compares with the stored values trimmed, as the form trims', () => {
    const padded = { ...STORED, legalName: ' Umoja Teachers Co-operative Society Ltd ' };
    expect(changedTenantFields(padded, STORED)).toEqual(REQUIRED);
  });

  it('accepts a pack code, none, or refuses a malformed one', () => {
    expect(tenantDraftSchema.safeParse({ ...VALID, regulatoryPackCode: '' }).success).toBe(true);
    expect(
      tenantDraftSchema.safeParse({ ...VALID, regulatoryPackCode: ' KE-SASRA-NWDT ' }),
    ).toMatchObject({ success: true, data: { regulatoryPackCode: 'KE-SASRA-NWDT' } });
    expect(tenantDraftSchema.safeParse({ ...VALID, regulatoryPackCode: 'ke-sasra' }).success).toBe(
      false,
    );
    expect(
      tenantDraftSchema.safeParse({ ...VALID, regulatoryPackCode: 'X'.repeat(65) }).success,
    ).toBe(false);
  });

  it('accepts the required fields alone, and refuses a part of the administrator', () => {
    expect(tenantAmendSchema.safeParse(REQUIRED).success).toBe(true);
    expect(tenantAmendSchema.safeParse({ ...REQUIRED, ...ADMIN }).success).toBe(true);
    const partial = tenantAmendSchema.safeParse({ ...REQUIRED, adminEmail: 'amina@umoja.example' });
    expect(partial.error?.issues[0]).toMatchObject({
      path: ['adminEmail'],
      message: 'Enter the first administrator in full.',
    });
  });

  it('builds the PATCH body with absent for kept fields, null for cleared ones', () => {
    expect(tenantAmendBody(REQUIRED)).toEqual({
      tenant_code: 'umoja-teachers',
      display_name: 'Umoja Teachers SACCO',
      country_code: 'KE',
      base_currency_code: 'KES',
      timezone: 'Africa/Nairobi',
    });
    expect(
      tenantAmendBody({
        ...REQUIRED,
        legalName: '',
        registrationNumber: 'CS/2019/0042',
        businessDate: '2026-10-05',
        ...ADMIN,
        adminSendApplicationInvite: 'false',
      }),
    ).toEqual({
      tenant_code: 'umoja-teachers',
      display_name: 'Umoja Teachers SACCO',
      country_code: 'KE',
      base_currency_code: 'KES',
      timezone: 'Africa/Nairobi',
      legal_name: null,
      registration_number: 'CS/2019/0042',
      business_date: '05-10-2026',
      admin: {
        email: 'amina@umoja.example',
        username: 'amina.otieno',
        display_name: 'Amina Otieno',
        phone_e164: '+254712000140',
        send_application_invite: false,
      },
    });
    // An empty business date is no date: the draft keeps its own.
    expect(tenantAmendBody({ ...REQUIRED, businessDate: '' })).not.toHaveProperty('business_date');
  });
});
