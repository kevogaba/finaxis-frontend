import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiPost, apiPut, getMember, getMemberIdentifiers, redirect, refresh } = vi.hoisted(() => ({
  apiPost: vi.fn(),
  apiPut: vi.fn(),
  getMember: vi.fn(),
  getMemberIdentifiers: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
  refresh: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  redirect,
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error;
  },
}));
vi.mock('next/cache', () => ({ refresh }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/auth/get-authenticated-user', () => ({
  getAuthenticatedUser: () => Promise.resolve({ id: 'u-1' }),
}));
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({ apiPost, apiPut }));
vi.mock('../record/member-record-service', () => ({ getMember, getMemberIdentifiers }));

const { BackendApiError } = await import('@/auth/backend-api');
const {
  saveAddresses,
  saveIdentity,
  saveNameAndMembership,
  savePersonalDetails,
  startApplication,
} = await import('./application-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const MEMBER = '1e000000-0000-4000-8000-000000000001';
const HEAD_OFFICE = '08000000-0000-4000-8000-000000000001';

const form = (values: unknown, over: Record<string, string> = {}) => {
  const data = new FormData();
  data.set('idempotencyKey', KEY);
  data.set('values', JSON.stringify(values));
  for (const [name, value] of Object.entries(over)) data.set(name, value);
  return data;
};
const draft = { memberId: MEMBER, rowVersion: '4' };

const start = {
  firstName: ' Neema ',
  middleName: '',
  lastName: 'Example',
  homeBranchId: HEAD_OFFICE,
  preferredLanguage: '',
};
const personal = {
  ...start,
  preferredLanguage: 'sw',
  dateOfBirth: '1990-02-01',
  placeOfBirth: '',
  gender: '',
  maritalStatus: '',
  nationality: '',
  occupation: '',
};
const stored = {
  id: MEMBER,
  rowVersion: 9,
  homeBranchId: HEAD_OFFICE,
  preferredLanguage: 'sw',
  person: {
    firstName: 'Amina',
    middleName: null,
    lastName: 'Draftee',
    dateOfBirth: null,
    placeOfBirth: null,
    occupation: null,
    gender: null,
    maritalStatus: null,
    nationality: null,
  },
  addresses: [
    {
      type: 'POSTAL',
      line1: 'P.O. Box 1',
      line2: null,
      locality: null,
      region: null,
      postalCode: null,
      countryCode: 'KE',
    },
  ],
};
const blankAddress = {
  line1: '',
  line2: '',
  locality: '',
  region: '',
  postalCode: '',
  countryCode: 'KE',
};

const refusedWith = (status: number, code: string) =>
  new BackendApiError(status, { code, requestId: 'req-1' });

describe('member application actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getMember.mockResolvedValue(stored);
    apiPost.mockResolvedValue({ id: MEMBER, status: 'DRAFT', row_version: 0 });
    apiPut.mockResolvedValue({ id: MEMBER, status: 'DRAFT', row_version: 5 });
  });

  it('starts an application and opens it, without a language nobody chose', async () => {
    await expect(startApplication(null, form(start))).rejects.toThrow(
      `NEXT_REDIRECT:/members/${MEMBER}`,
    );
    expect(apiPost).toHaveBeenCalledWith(
      '/api/v1/members',
      {
        member_type: 'INDIVIDUAL',
        home_branch_id: HEAD_OFFICE,
        person: { first_name: 'Neema', last_name: 'Example' },
      },
      KEY,
    );
  });

  it('saves personal details with the stored addresses, on the version the page was opened on', async () => {
    await expect(savePersonalDetails(null, form(personal, draft))).rejects.toThrow(
      `NEXT_REDIRECT:/members/${MEMBER}`,
    );
    // Not the version just read: a retry must repeat the request, and a stale page must be refused.
    expect(apiPut).toHaveBeenCalledWith(
      `/api/v1/members/${MEMBER}`,
      {
        row_version: 4,
        home_branch_id: HEAD_OFFICE,
        preferred_language: 'sw',
        person: { first_name: 'Neema', last_name: 'Example', date_of_birth: '01-02-1990' },
        addresses: [{ address_type: 'POSTAL', line1: 'P.O. Box 1', country_code: 'KE' }],
      },
      KEY,
    );
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('saves addresses with the stored person, branch and language', async () => {
    const values = { physical: { ...blankAddress, line1: '1 Example Lane' }, postal: blankAddress };
    await expect(saveAddresses(null, form(values, draft))).rejects.toThrow(
      `NEXT_REDIRECT:/members/${MEMBER}/addresses`,
    );
    expect(apiPut.mock.calls[0]?.[1]).toEqual({
      row_version: 4,
      home_branch_id: HEAD_OFFICE,
      preferred_language: 'sw',
      person: { first_name: 'Amina', last_name: 'Draftee' },
      addresses: [{ address_type: 'PHYSICAL', line1: '1 Example Lane', country_code: 'KE' }],
    });
  });

  it('names the field a value is refused at, inside a section too', async () => {
    expect(await startApplication(null, form({ ...start, lastName: '' }))).toMatchObject({
      ok: false,
      fieldErrors: { lastName: 'Enter the last name.' },
    });
    const values = { physical: { ...blankAddress, region: 'Nyanza' }, postal: blankAddress };
    expect(await saveAddresses(null, form(values, draft))).toMatchObject({
      fieldErrors: {
        'physical.line1': 'Enter the first line, or clear the rest of this address.',
      },
    });
    const broken = form(start);
    broken.set('values', '{');
    expect(await startApplication(null, broken)).toMatchObject({
      ok: false,
      formError: 'Check the highlighted fields and try again.',
    });
    expect(apiPost).not.toHaveBeenCalled();
    expect(apiPut).not.toHaveBeenCalled();
  });

  it.each([
    [
      409,
      'member.stale',
      'This application changed after you opened this page. Nothing was saved.',
    ],
    [403, 'member.not_author', 'Only the person who started this application can change it.'],
    [
      409,
      'member.not_draft',
      "This application is no longer a draft, so it can't be changed here.",
    ],
    [
      409,
      'member.business_date_missing',
      'The institution has no business date yet, so only English can be saved. Choose English, or ask your administrator to open the business date.',
    ],
    [
      409,
      'data_keys.unavailable',
      "Protected details can't be saved right now. Try again in a moment, and tell your administrator if it keeps happening.",
    ],
  ])('explains %i %s', async (status, code, formError) => {
    apiPut.mockRejectedValueOnce(refusedWith(status, code));
    expect(await saveNameAndMembership(null, form(personal, draft))).toMatchObject({
      ok: false,
      code,
      formError,
      requestId: 'req-1',
    });
  });

  it('takes a refusal about one field to that field', async () => {
    apiPost.mockRejectedValueOnce(refusedWith(422, 'member.home_branch_not_active'));
    expect(await startApplication(null, form(start))).toMatchObject({
      fieldErrors: { homeBranchId: "This branch isn't active. Choose another." },
    });
    apiPost.mockRejectedValueOnce(refusedWith(422, 'member.language_not_supported'));
    expect(await startApplication(null, form(start))).toMatchObject({
      fieldErrors: {
        preferredLanguage: "The institution doesn't use this language. Choose another.",
      },
    });
  });

  it.each([
    'regulatory.binding_missing',
    'regulatory.pack_version_missing',
    'regulatory.parameter_missing',
    'regulatory.pack_version_content_mismatch',
  ])('says only English can be saved when the pack cannot be read (%s)', async (code) => {
    apiPost.mockRejectedValueOnce(refusedWith(409, code));
    expect(await startApplication(null, form(start))).toMatchObject({
      formError: "The institution's list of languages can't be read, so only English can be saved.",
      fieldErrors: { preferredLanguage: 'Choose English, or ask your administrator.' },
    });
  });

  it.each([
    ['member.home_branch_not_active', "The application's home branch isn't active any more."],
    ['member.language_not_supported', "The application's preferred language can't be used now."],
    ['member.business_date_missing', "The application's preferred language can't be used now."],
    ['regulatory.binding_missing', "The application's preferred language can't be used now."],
  ])('sends a page without that field’s %s to the page that can mend it', async (code, reason) => {
    apiPut.mockRejectedValue(refusedWith(409, code));
    const values = { physical: { ...blankAddress, line1: '1 Example Lane' }, postal: blankAddress };
    const explained = {
      formError: `${reason} Change it under Name and membership, then save this again.`,
      fieldErrors: {},
    };
    expect(await saveAddresses(null, form(values, draft))).toMatchObject(explained);
    expect(await savePersonalDetails(null, form(personal, draft))).toMatchObject(explained);
  });

  it('says that an earlier try was saved when the same key returns with other values', async () => {
    apiPost.mockRejectedValueOnce(refusedWith(409, 'idempotency_key_reused'));
    expect(await startApplication(null, form(start))).toMatchObject({
      formError:
        'Your first try was saved, without what you changed since. Look for it under Applications before you start another.',
    });
    apiPut.mockRejectedValueOnce(refusedWith(409, 'idempotency_key_reused'));
    expect(await savePersonalDetails(null, form(personal, draft))).toMatchObject({
      formError: 'Your first try was saved, without what you changed since.',
    });
  });

  describe('saveIdentity', () => {
    const identity = {
      nationalId: '12345678',
      nationalIdExpiresOn: '',
      passport: '',
      passportExpiresOn: '',
      taxId: '',
      phone: '',
      email: '',
    };
    beforeEach(() => {
      getMemberIdentifiers.mockResolvedValue({ identifiers: [] });
    });

    it('replaces the set, on the version the page was opened on', async () => {
      await expect(saveIdentity(null, form(identity, draft))).rejects.toThrow(
        `NEXT_REDIRECT:/members/${MEMBER}`,
      );
      expect(apiPut).toHaveBeenCalledWith(
        `/api/v1/members/${MEMBER}/identifiers`,
        { row_version: 4, identifiers: [{ identifier_type: 'NATIONAL_ID', value: '12345678' }] },
        KEY,
      );
    });

    it('takes a refused number to the phone, the one value only the platform can check', async () => {
      apiPut.mockRejectedValue(refusedWith(422, 'member.identifier_invalid'));
      expect(await saveIdentity(null, form({ ...identity, phone: '12345' }, draft))).toMatchObject({
        ok: false,
        formError: "The phone number wasn't accepted. Nothing was saved.",
        fieldErrors: { phone: expect.stringContaining('Check the number.') as string },
      });
      expect(await saveIdentity(null, form(identity, draft))).toMatchObject({
        ok: false,
        fieldErrors: {},
      });
    });
  });
});
