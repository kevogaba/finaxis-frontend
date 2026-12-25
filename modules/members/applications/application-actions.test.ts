import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PHONE_INVALID } from '@/lib/phone';

const {
  apiPatch,
  apiPost,
  apiPostFile,
  apiPut,
  getMember,
  getMemberEmployments,
  getMemberSignatories,
  getMemberIdentifiers,
  getMemberRelatedParties,
  redirect,
  refresh,
} = vi.hoisted(() => ({
  apiPatch: vi.fn(),
  apiPost: vi.fn(),
  apiPostFile: vi.fn(),
  apiPut: vi.fn(),
  getMember: vi.fn(),
  getMemberEmployments: vi.fn(),
  getMemberSignatories: vi.fn(),
  getMemberIdentifiers: vi.fn(),
  getMemberRelatedParties: vi.fn(),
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
vi.mock('@/lib/api/tenant-api', () => ({ apiPatch, apiPost, apiPostFile, apiPut }));
vi.mock('../record/member-record-service', () => ({
  getMember,
  getMemberEmployments,
  getMemberSignatories,
  getMemberIdentifiers,
  getMemberRelatedParties,
}));

const { BackendApiError } = await import('@/auth/backend-api');
const {
  addDocument,
  removeDocument,
  removeEmployment,
  removeRelatedParty,
  removeSignatory,
  saveAddresses,
  saveDocumentDetails,
  saveEmployment,
  saveIdentity,
  saveMandateRule,
  saveNameAndMembership,
  savePersonalDetails,
  saveRelatedParties,
  saveEntityName,
  saveSignatory,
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
  memberType: 'INDIVIDUAL',
  firstName: ' Neema ',
  middleName: '',
  lastName: 'Example',
  name: '',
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

const refusedWith = (status: number, code: string, field?: string) =>
  new BackendApiError(status, { code, requestId: 'req-1', field });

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

  it('starts one for a group by its name alone', async () => {
    const group = { ...start, memberType: 'GROUP', name: ' Umoja Group ' };
    await expect(startApplication(null, form(group))).rejects.toThrow('NEXT_REDIRECT');
    // Not the names typed before the type was changed: the platform refuses them for a group.
    expect(apiPost.mock.calls[0]?.[1]).toEqual({
      member_type: 'GROUP',
      home_branch_id: HEAD_OFFICE,
      name: 'Umoja Group',
    });
  });

  it('saves the name of a group with its stored addresses, and its addresses with its name', async () => {
    getMember.mockResolvedValue({ ...stored, displayName: 'Umoja Group', person: null });
    const values = { name: 'Umoja Women', homeBranchId: HEAD_OFFICE, preferredLanguage: 'sw' };
    await expect(saveEntityName(null, form(values, draft))).rejects.toThrow('NEXT_REDIRECT');
    const body = apiPut.mock.calls[0]?.[1];
    expect(body).toMatchObject({ name: 'Umoja Women', addresses: [{ line1: 'P.O. Box 1' }] });
    expect(body).not.toHaveProperty('person');

    const addresses = {
      physical: { ...blankAddress, line1: '1 Example Lane' },
      postal: blankAddress,
    };
    await expect(saveAddresses(null, form(addresses, draft))).rejects.toThrow('NEXT_REDIRECT');
    expect(apiPut.mock.calls[1]?.[1]).toMatchObject({ name: 'Umoja Group' });
    expect(apiPut.mock.calls[1]?.[1]).not.toHaveProperty('person');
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
      'member.erased',
      "This person's details were erased, so the application can't be changed.",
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

  it.each([
    [
      422,
      'member.member_type_not_allowed',
      "The institution's by-laws don't admit this type of member. Nothing was started.",
      { memberType: "The by-laws don't admit this type." },
    ],
    [
      409,
      'member.bylaw_version_missing',
      'No by-laws are in force yet, so only an individual can apply. Ask your administrator to record the by-laws.',
      { memberType: 'Only an individual can apply now.' },
    ],
    [
      409,
      'member.bylaw_parameter_missing',
      "The by-laws in force don't say who can be a member, so the application can't be started. Ask your administrator.",
      {},
    ],
  ])(
    'names what the by-laws keep from starting (%i %s)',
    async (status, code, formError, fieldErrors) => {
      apiPost.mockRejectedValueOnce(refusedWith(status, code));
      expect(await startApplication(null, form(start))).toMatchObject({ formError, fieldErrors });
    },
  );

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
      registrationNumber: '',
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

    it('takes a refused number to the field the platform names', async () => {
      const values = { ...identity, phone: '+254700000101' };
      apiPut.mockRejectedValue(refusedWith(422, 'member.identifier_invalid', 'identifiers[1]'));
      expect(await saveIdentity(null, form(values, draft))).toMatchObject({
        ok: false,
        formError: "The phone number wasn't accepted. Nothing was saved.",
        fieldErrors: { phone: PHONE_INVALID },
      });
      apiPut.mockRejectedValue(refusedWith(422, 'member.identifier_invalid', 'identifiers[0]'));
      expect(await saveIdentity(null, form(values, draft))).toMatchObject({
        formError: "The national ID wasn't accepted. Nothing was saved.",
        fieldErrors: { nationalId: 'Check this number and enter it again.' },
      });
      // An older platform, or one that names no entry.
      apiPut.mockRejectedValue(refusedWith(422, 'member.identifier_invalid'));
      expect(await saveIdentity(null, form(identity, draft))).toMatchObject({
        ok: false,
        fieldErrors: {},
      });
    });
  });

  describe('saveRelatedParties', () => {
    const party = {
      kind: 'NOMINEE',
      fullName: 'Adhiambo Sample',
      relationship: 'Daughter',
      contact: '+254700000102',
      share: '40',
      dateOfBirth: '2015-09-09',
      guardianName: '',
      guardianContact: '',
      identificationType: '',
      identificationNumber: '',
    };
    beforeEach(() => {
      getMemberRelatedParties.mockResolvedValue({ parties: [] });
    });

    it('replaces everybody, and leaves a nominee’s age to the platform', async () => {
      await expect(saveRelatedParties(null, form({ parties: [party] }, draft))).rejects.toThrow(
        `NEXT_REDIRECT:/members/${MEMBER}/related-parties`,
      );
      expect(apiPut).toHaveBeenCalledWith(
        `/api/v1/members/${MEMBER}/related-parties`,
        {
          row_version: 4,
          related_parties: [
            {
              relation_kind: 'NOMINEE',
              full_name: 'Adhiambo Sample',
              relationship: 'Daughter',
              contact: '+254700000102',
              allocation_percent: '40',
              date_of_birth: '09-09-2015',
            },
          ],
        },
        KEY,
      );
    });

    it('returns a problem to the person it is about', async () => {
      const values = { parties: [party, { ...party, share: 'half' }] };
      expect(await saveRelatedParties(null, form(values, draft))).toMatchObject({
        ok: false,
        fieldErrors: { 'parties.1.share': expect.any(String) as string },
      });
      expect(apiPut).not.toHaveBeenCalled();
    });

    it('sends a contact the page doesn’t show as it is stored', async () => {
      const values = { parties: [{ ...party, contact: '0700 000 10' }] };
      const save = (part: string) =>
        saveRelatedParties(null, form(values, { ...draft, own: '0', part }));
      expect(await save('share')).toMatchObject({
        fieldErrors: { 'parties.0.contact': expect.any(String) as string },
      });
      expect(apiPut).not.toHaveBeenCalled();
      await expect(save('person')).rejects.toThrow('NEXT_REDIRECT');
      expect(apiPut.mock.calls[0]?.[1]).toMatchObject({
        related_parties: [{ contact: '0700 000 10' }],
      });
    });

    it('takes a refusal to the person on the page', async () => {
      const values = { parties: [{ ...party, fullName: 'Otieno Sample' }, party] };
      const save = () => saveRelatedParties(null, form(values, { ...draft, own: '1' }));
      apiPut.mockRejectedValue(refusedWith(422, 'member.guardian_required', 'related_parties[1]'));
      expect(await save()).toMatchObject({
        code: 'member.guardian_required',
        formError: expect.stringMatching(/^This nominee is under 18/) as string,
        fieldErrors: { 'parties.1.guardianName': "Enter the guardian's name." },
      });
      apiPut.mockRejectedValue(
        refusedWith(422, 'member.identification_invalid', 'related_parties[1]'),
      );
      expect(await save()).toMatchObject({
        fieldErrors: { 'parties.1.identificationNumber': expect.any(String) as string },
      });
    });

    it('names somebody else who has to be corrected first', async () => {
      const values = { parties: [{ ...party, fullName: 'Otieno Sample' }, party] };
      const save = () => saveRelatedParties(null, form(values, { ...draft, own: '1' }));
      apiPut.mockRejectedValue(refusedWith(422, 'member.guardian_required', 'related_parties[0]'));
      expect(await save()).toMatchObject({
        formError:
          'Otieno Sample is under 18 now, so they need a guardian first. Nothing was saved. Go back to the list, add their guardian, then add this again.',
        fieldErrors: {},
      });
      apiPut.mockRejectedValue(
        refusedWith(422, 'member.identification_invalid', 'related_parties[0]'),
      );
      expect(await save()).toMatchObject({
        formError:
          "Otieno Sample's details have to be corrected first. Nothing was saved. Go back to the list, open them, then add this again.",
      });
    });

    it('explains a missing guardian and a missing business date', async () => {
      const save = () => saveRelatedParties(null, form({ parties: [party] }, draft));
      apiPut.mockRejectedValue(refusedWith(422, 'member.guardian_required'));
      expect(await save()).toMatchObject({
        code: 'member.guardian_required',
        formError: expect.stringContaining('A nominee is under 18') as string,
      });
      apiPut.mockRejectedValue(refusedWith(409, 'member.business_date_missing'));
      expect(await save()).toMatchObject({
        formError: expect.stringContaining("a nominee's age can't be checked") as string,
      });
    });

    it('takes one person out and returns the rest as stored', async () => {
      const stored = (id: string, fullName: string) => ({
        id,
        kind: 'NEXT_OF_KIN',
        fullName,
        relationship: 'Aunt',
        contact: null,
        allocationPercent: null,
        dateOfBirth: null,
        guardianName: null,
        guardianContact: null,
        identificationType: null,
        identificationNumber: null,
      });
      const [gone, kept] = [
        '1e300000-0000-4000-8000-000000000001',
        '1e300000-0000-4000-8000-000000000002',
      ] as const;
      getMemberRelatedParties.mockResolvedValue({
        parties: [stored(gone, 'Otieno Sample'), stored(kept, 'Adhiambo Sample')],
      });
      expect(await removeRelatedParty(null, form({}, { ...draft, partyId: gone }))).toEqual({
        ok: true,
      });
      expect(apiPut).toHaveBeenCalledWith(
        `/api/v1/members/${MEMBER}/related-parties`,
        {
          row_version: 4,
          related_parties: [
            { relation_kind: 'NEXT_OF_KIN', full_name: 'Adhiambo Sample', relationship: 'Aunt' },
          ],
        },
        KEY,
      );
      apiPut.mockRejectedValueOnce(refusedWith(409, 'member.stale'));
      expect(await removeRelatedParty(null, form({}, { ...draft, partyId: gone }))).toMatchObject({
        formError:
          'This application changed after you opened this page. Nobody was removed. Close this and reload the page.',
      });
      apiPut.mockRejectedValueOnce(refusedWith(409, 'member.business_date_missing'));
      expect(await removeRelatedParty(null, form({}, { ...draft, partyId: gone }))).toMatchObject({
        formError: expect.stringMatching(/nominee's age can't be checked/) as string,
      });
    });

    it('leaves what is recorded about the others to the platform', async () => {
      const other = { ...party, dateOfBirth: '1899-12-31' };
      const values = { parties: [other, party] };
      await expect(saveRelatedParties(null, form(values, { ...draft, own: '1' }))).rejects.toThrow(
        'NEXT_REDIRECT',
      );
      expect(await saveRelatedParties(null, form(values, { ...draft, own: '0' }))).toMatchObject({
        fieldErrors: { 'parties.0.dateOfBirth': 'Check the year.' },
      });
    });
  });

  describe('employments', () => {
    const EMPLOYER = '2a000000-0000-4000-8000-000000000001';
    const other = { employer_id: EMPLOYER, from_date: '01-01-2015', to_date: '31-12-2019' };
    const values = {
      employerId: EMPLOYER,
      payrollNumber: ' tf/00 417 ',
      fromDate: '2020-01-01',
      toDate: '',
      others: [other],
    };

    it('sends the one on the page after the others as they were read', async () => {
      await expect(saveEmployment(null, form(values, draft))).rejects.toThrow(
        `NEXT_REDIRECT:/members/${MEMBER}/employment`,
      );
      expect(apiPut).toHaveBeenCalledWith(
        `/api/v1/members/${MEMBER}/employments`,
        {
          row_version: 4,
          employments: [
            other,
            { employer_id: EMPLOYER, payroll_number: 'TF/00417', from_date: '01-01-2020' },
          ],
        },
        KEY,
      );
    });

    it('takes a refusal that names nothing to the field it is about', async () => {
      apiPut.mockRejectedValue(refusedWith(409, 'member.payroll_number_duplicate'));
      expect(await saveEmployment(null, form(values, draft))).toMatchObject({
        formError: expect.stringContaining('Another member or application') as string,
        fieldErrors: { payrollNumber: expect.any(String) as string },
      });
      apiPut.mockRejectedValue(refusedWith(422, 'member.employment_periods_overlap'));
      expect(await saveEmployment(null, form(values, draft))).toMatchObject({
        fieldErrors: { fromDate: expect.any(String) as string },
      });
    });

    it('takes one out and returns the rest as stored', async () => {
      const stored = (id: string, payrollNumber: string | null) => ({
        id,
        employerId: EMPLOYER,
        employerCode: 'TEA-01',
        employerName: 'Sample Tea Factory',
        payrollNumber,
        fromDate: '01-01-2015',
        toDate: null,
      });
      const [gone, kept] = [
        '1e500000-0000-4000-8000-000000000001',
        '1e500000-0000-4000-8000-000000000002',
      ] as const;
      getMemberEmployments.mockResolvedValue({
        employments: [stored(gone, 'A1'), stored(kept, 'B2')],
      });
      expect(await removeEmployment(null, form({}, { ...draft, employmentId: gone }))).toEqual({
        ok: true,
      });
      expect(apiPut).toHaveBeenLastCalledWith(
        `/api/v1/members/${MEMBER}/employments`,
        {
          row_version: 4,
          employments: [{ employer_id: EMPLOYER, payroll_number: 'B2', from_date: '01-01-2015' }],
        },
        KEY,
      );
    });
  });

  describe('the signatories', () => {
    const CHAIR = '1e000000-0000-4000-8000-000000000002';
    const TREASURER = '1e000000-0000-4000-8000-000000000003';
    const others = [{ member_id: CHAIR, role: 'Chair' }];

    it('adds one beside the others, and saves the rule beside everybody', async () => {
      const values = { mandateRule: 'ANY_TWO', memberId: TREASURER, role: 'Treasurer', others };
      await expect(saveSignatory(null, form(values, draft))).rejects.toThrow(
        `NEXT_REDIRECT:/members/${MEMBER}/signatories`,
      );
      expect(apiPut).toHaveBeenLastCalledWith(
        `/api/v1/members/${MEMBER}/signatories`,
        {
          row_version: 4,
          mandate_rule: 'ANY_TWO',
          signatories: [...others, { member_id: TREASURER, role: 'Treasurer' }],
        },
        KEY,
      );
      await expect(
        saveMandateRule(null, form({ mandateRule: 'ALL', others }, draft)),
      ).rejects.toThrow('NEXT_REDIRECT');
      expect(apiPut.mock.calls.at(-1)?.[1]).toEqual({
        row_version: 4,
        mandate_rule: 'ALL',
        signatories: others,
      });
    });

    it('removes one, and keeps the rule and everybody else', async () => {
      getMemberSignatories.mockResolvedValue({
        mandateRule: 'ANY_ONE',
        signatories: [
          { memberId: CHAIR, role: 'Chair' },
          { memberId: TREASURER, role: 'Treasurer' },
        ],
      });
      expect(await removeSignatory(null, form({}, { ...draft, signatoryId: TREASURER }))).toEqual({
        ok: true,
      });
      expect(apiPut.mock.calls.at(-1)?.[1]).toEqual({
        row_version: 4,
        mandate_rule: 'ANY_ONE',
        signatories: others,
      });
    });

    it('says who can no longer sign, by the place the platform names', async () => {
      const values = { mandateRule: 'ANY_TWO', memberId: TREASURER, role: 'Treasurer', others };
      const refuse = (field?: string) => {
        apiPut.mockRejectedValueOnce(refusedWith(422, 'member.signatory_not_eligible', field));
      };
      refuse('signatories[1]');
      expect(await saveSignatory(null, form(values, draft))).toMatchObject({
        formError: "This person can't sign for others. Nothing was saved.",
        fieldErrors: { memberId: expect.stringMatching(/Choose somebody else/) as string },
      });
      refuse('signatories[0]');
      expect(await saveSignatory(null, form(values, draft))).toMatchObject({
        formError: expect.stringMatching(
          /^The signatory recorded as Chair can no longer sign for others/,
        ) as string,
        fieldErrors: {},
      });
      refuse('signatories[0]');
      const rule = { mandateRule: 'ANY_TWO', others };
      expect(await saveMandateRule(null, form(rule, draft))).toMatchObject({
        formError: expect.stringMatching(/^The signatory recorded as Chair/) as string,
      });
      refuse();
      expect(await saveSignatory(null, form(values, draft))).toMatchObject({
        formError: expect.stringMatching(/^One of the signatories can no longer sign/) as string,
      });
    });
  });

  describe('a member already admitted', () => {
    const CHANGE = '1ea00000-0000-4000-8000-000000000001';
    const PATH = `/api/v1/members/${MEMBER}/changes`;
    const proposing = { ...draft, proposes: '1' };
    const values = { ...personal, firstName: 'Amina', lastName: 'Draftee' };

    beforeEach(() => {
      apiPost.mockResolvedValue({ id: CHANGE });
    });

    it('proposes only what differs, with room for files, and opens the change', async () => {
      await expect(savePersonalDetails(null, form(values, proposing))).rejects.toThrow(
        `NEXT_REDIRECT:/members/${MEMBER}/changes/${CHANGE}`,
      );
      expect(apiPost).toHaveBeenLastCalledWith(
        PATH,
        {
          row_version: 4,
          identity: {
            person: { first_name: 'Amina', last_name: 'Draftee', date_of_birth: '01-02-1990' },
          },
          documents: true,
        },
        KEY,
      );
      expect(apiPut).not.toHaveBeenCalled();
    });

    it('sends nothing when nothing differs', async () => {
      const same = { ...values, dateOfBirth: '' };
      expect(await saveNameAndMembership(null, form(same, proposing))).toMatchObject({
        code: 'member.change_empty',
        formError: 'Nothing here differs from the record, so there is nothing to propose.',
      });
      expect(apiPost).not.toHaveBeenCalled();
    });

    it('proposes the signatories whole, and says who can’t sign', async () => {
      const others = [{ member_id: HEAD_OFFICE, role: 'Chair' }];
      const rule = { mandateRule: 'ALL', others };
      await expect(saveMandateRule(null, form(rule, proposing))).rejects.toThrow('/changes/');
      expect(apiPost.mock.calls.at(-1)?.[1]).toEqual({
        row_version: 4,
        signatories: { mandate_rule: 'ALL', signatories: others },
        documents: true,
      });
      apiPost.mockRejectedValueOnce(
        refusedWith(422, 'member.signatory_not_eligible', 'signatories.signatories[0]'),
      );
      expect(await saveMandateRule(null, form(rule, proposing))).toMatchObject({
        formError: expect.stringMatching(/^The signatory recorded as Chair/) as string,
      });
      getMemberSignatories.mockResolvedValue({
        mandateRule: 'ANY_ONE',
        signatories: [{ memberId: MEMBER, role: 'Treasurer' }],
      });
      await expect(
        removeSignatory(null, form({}, { ...proposing, signatoryId: MEMBER })),
      ).rejects.toThrow('/changes/');
      expect(apiPost.mock.calls.at(-1)?.[1]).toMatchObject({
        signatories: { mandate_rule: 'ANY_ONE', signatories: [] },
      });
    });

    it.each([
      ['member.stale', /record changed after you opened this page/],
      ['member.change_pending', /Another change to this member is waiting/],
      ['member.change_not_allowed', /can no longer be changed/],
      ['idempotency_key_reused', /first try was proposed/],
    ])('explains %s', async (code, message) => {
      apiPost.mockRejectedValueOnce(refusedWith(409, code));
      expect(await savePersonalDetails(null, form(values, proposing))).toMatchObject({
        formError: expect.stringMatching(message) as string,
      });
    });
  });

  describe('the documents', () => {
    const DOCUMENT = '1e600000-0000-4000-8000-000000000001';
    const scan = new File(['%PDF'], 'scan.pdf', { type: 'application/pdf' });
    const upload = (values: object, file: File = scan) => {
      const data = form(values, draft);
      data.set('file', file);
      return data;
    };
    const ID_SCAN = { documentType: 'ID_SCAN', expiresOn: '2030-01-31' };

    beforeEach(() => {
      apiPostFile.mockResolvedValue({ document_id: DOCUMENT });
    });

    it('sends the file as it is, and asks for a payment’s reference after it', async () => {
      await expect(addDocument(null, upload(ID_SCAN))).rejects.toThrow(
        `NEXT_REDIRECT:/members/${MEMBER}/documents`,
      );
      expect(apiPostFile).toHaveBeenLastCalledWith(
        `/api/v1/members/${MEMBER}/documents/ID_SCAN?row_version=4&expires_on=31-01-2030`,
        expect.any(File),
        KEY,
      );
      await expect(
        addDocument(null, upload({ documentType: 'PROOF_OF_PAYMENT', expiresOn: '' })),
      ).rejects.toThrow(`NEXT_REDIRECT:/members/${MEMBER}/edit/documents/${DOCUMENT}`);
    });

    it('checks the file again, and takes a refusal of it to its field', async () => {
      const heic = new File(['x'], 'photo.heic', { type: 'image/heic' });
      expect(await addDocument(null, upload(ID_SCAN, heic))).toMatchObject({
        fieldErrors: { file: 'Choose a JPEG, PNG or PDF file.' },
      });
      expect(await addDocument(null, form(ID_SCAN, draft))).toMatchObject({ ok: false });
      expect(apiPostFile).not.toHaveBeenCalled();

      apiPostFile.mockRejectedValueOnce(refusedWith(422, 'document_store.content_mismatch'));
      expect(await addDocument(null, upload(ID_SCAN))).toMatchObject({
        formError: "This file isn't what its name says it is. Nothing was saved.",
        fieldErrors: { file: 'Choose a JPEG, PNG or PDF file.' },
      });
      apiPostFile.mockRejectedValueOnce(refusedWith(503, 'document_store.unavailable'));
      expect(await addDocument(null, upload(ID_SCAN))).toMatchObject({
        formError: expect.stringMatching(/Try again in a few minutes/) as string,
      });
    });

    it('sets both details of one, and removes one', async () => {
      const sent = { ...draft, documentId: DOCUMENT };
      await expect(
        saveDocumentDetails(null, form({ expiresOn: '', paymentReference: ' MP 77 ' }, sent)),
      ).rejects.toThrow(`NEXT_REDIRECT:/members/${MEMBER}/documents`);
      expect(apiPatch).toHaveBeenLastCalledWith(
        `/api/v1/members/${MEMBER}/documents/${DOCUMENT}`,
        { row_version: 4, payment_reference: 'MP 77' },
        KEY,
      );
      expect(await removeDocument(null, form({}, sent))).toEqual({ ok: true });
      expect(apiPost).toHaveBeenLastCalledWith(
        `/api/v1/members/${MEMBER}/documents/${DOCUMENT}/remove`,
        { row_version: 4 },
        KEY,
      );
    });
  });
});
