import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';

const mocks = vi.hoisted(() => ({
  apiPost: vi.fn(),
  getMemberEmployments: vi.fn(),
  getMemberIdentifiers: vi.fn(),
  getMemberRelatedParties: vi.fn(),
}));
const { apiPost, getMemberEmployments, getMemberIdentifiers, getMemberRelatedParties } = mocks;
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  },
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error;
  },
}));
vi.mock('@/lib/api/tenant-api', () => ({ apiPost }));
vi.mock('@/auth/get-authenticated-user', () => ({
  getAuthenticatedUser: () => Promise.resolve({ id: 'u-1' }),
}));
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile: vi.fn() }));
vi.mock('../record/member-record-service', () => ({ ...mocks, getMember: vi.fn() }));

const { proposeEmployment, proposeIdentifier, proposeParty } = await import('./set-change-actions');
const { blankParty } = await import('../applications/related-parties-schema');

const MEMBER = '1e000000-0000-4000-8000-000000000001';
const KEY = '0f000000-0000-4000-8000-000000000001';
const EMPLOYER = '1e400000-0000-4000-8000-000000000001';
const [A, B, E1, E2] = [1, 2, 3, 4].map(
  (n) => `1e300000-0000-4000-8000-00000000000${String(n)}`,
) as [string, string, string, string];
const sent = (values: object, over: Record<string, string> = {}) => {
  const formData = new FormData();
  for (const [name, value] of Object.entries({
    idempotencyKey: KEY,
    memberId: MEMBER,
    rowVersion: '4',
    proposes: '1',
    values: JSON.stringify(values),
    ...over,
  })) {
    formData.set(name, value);
  }
  return formData;
};
const refuse = (code: string, field?: string) => {
  apiPost.mockRejectedValue(new BackendApiError(422, { code, requestId: 'req-1', field }));
};
const proposed = () => apiPost.mock.calls.at(-1)?.[1] as Record<string, unknown>;

beforeEach(() => {
  vi.resetAllMocks();
  apiPost.mockResolvedValue({ id: '1ea00000-0000-4000-8000-000000000001' });
});

describe('proposeIdentifier', () => {
  const identifier = (type: string, value: string, expiresOn: string | null = null) => ({
    id: type,
    type,
    value,
    verificationStatus: 'VERIFIED',
    expiresOn,
  });
  const phone = { type: 'PHONE', value: '+254700000199', expiresOn: '' };

  beforeEach(() => {
    getMemberIdentifiers.mockResolvedValue({
      rowVersion: 4,
      identifiers: [
        identifier('PASSPORT', '****2345', '30-06-2031'),
        identifier('PHONE', '*********0101'),
      ],
    });
  });

  it('states the one that changes, and keeps the others by their id', async () => {
    await expect(proposeIdentifier(null, sent(phone))).rejects.toThrow('/changes/');
    expect(proposed()).toEqual({
      row_version: 4,
      identifiers: [{ identifier_type: 'PHONE', value: '+254700000199' }],
      kept_identifier_ids: ['PASSPORT'],
      documents: true,
    });
  });

  it('takes one off, and says what it leaves', async () => {
    const form = sent({ type: 'PHONE' }, { removes: '1' });
    await expect(proposeIdentifier(null, form)).rejects.toThrow('/changes/');
    expect(proposed()).toMatchObject({ identifiers: [], kept_identifier_ids: ['PASSPORT'] });
  });

  it('proposes nothing against a record that changed since', async () => {
    getMemberIdentifiers.mockResolvedValue({ rowVersion: 5, identifiers: [] });
    expect(await proposeIdentifier(null, sent(phone))).toMatchObject({ code: 'member.stale' });
    expect(apiPost).not.toHaveBeenCalled();
    getMemberIdentifiers.mockResolvedValue({ rowVersion: 4, identifiers: [] });
    refuse('member.kept_entry_unknown', 'kept_identifier_ids[0]');
    expect(await proposeIdentifier(null, sent(phone))).toMatchObject({
      formError: expect.stringMatching(/^This record changed/) as string,
    });
  });

  it('checks the value by its type, and takes a refusal to it', async () => {
    const form = (value: string) => sent({ ...phone, type: 'TAX_ID', value });
    expect(await proposeIdentifier(null, form('a'))).toMatchObject({
      fieldErrors: { value: 'Use 4 to 30 letters and digits.' },
    });
    getMemberIdentifiers.mockResolvedValue({ rowVersion: 4, identifiers: [] });
    refuse('member.identifier_invalid', 'identifiers[0]');
    expect(await proposeIdentifier(null, form('A1234'))).toMatchObject({
      fieldErrors: { value: expect.any(String) as string },
    });
  });
});

describe('proposeEmployment', () => {
  const employment = (id: string, payrollNumber: string | null) => ({
    id,
    employerId: EMPLOYER,
    employerCode: 'TEA',
    employerName: 'Tea',
    payrollNumber,
    fromDate: '01-01-2020',
    toDate: null,
  });
  const values = {
    employerId: EMPLOYER,
    payrollNumber: 'H-1',
    fromDate: '2015-03-01',
    toDate: '2019-12-31',
    others: [],
  };

  beforeEach(() => {
    getMemberEmployments.mockResolvedValue({
      rowVersion: 4,
      employments: [employment(E1, '****0417'), employment(E2, null)],
    });
  });

  it('adds one, and keeps the others by their id', async () => {
    await expect(proposeEmployment(null, sent(values))).rejects.toThrow('/changes/');
    expect(proposed()).toMatchObject({
      employments: [
        {
          employer_id: EMPLOYER,
          payroll_number: 'H-1',
          from_date: '01-03-2015',
          to_date: '31-12-2019',
        },
      ],
      kept_employment_ids: [E1, E2],
    });
  });

  it('names the one that changes by its id, so a number left blank stays', async () => {
    const blank = { ...values, payrollNumber: '' };
    await expect(proposeEmployment(null, sent(blank, { entryId: E1 }))).rejects.toThrow(
      '/changes/',
    );
    const terms = { employer_id: EMPLOYER, from_date: '01-03-2015', to_date: '31-12-2019' };
    expect(proposed()).toEqual({
      row_version: 4,
      employments: [],
      amended_employments: [{ employment_id: E1, employment: terms }],
      kept_employment_ids: [E2],
      documents: true,
    });
  });

  it('takes the number off only when asked, whatever was typed before', async () => {
    const form = sent({ ...values, removesPayrollNumber: true }, { entryId: E1 });
    await expect(proposeEmployment(null, form)).rejects.toThrow('/changes/');
    const [amended] = proposed().amended_employments as { employment: object }[];
    expect(amended).toMatchObject({ employment_id: E1, remove_payroll_number: true });
    expect(amended?.employment).not.toHaveProperty('payroll_number');
  });

  it('takes one off', async () => {
    const form = sent(values, { entryId: E1, removes: '1' });
    await expect(proposeEmployment(null, form)).rejects.toThrow('/changes/');
    expect(proposed()).toMatchObject({ employments: [], kept_employment_ids: [E2] });
  });

  it('takes a refusal to its field', async () => {
    refuse('member.employment_periods_overlap', 'employments[0]');
    expect(await proposeEmployment(null, sent(values))).toMatchObject({
      fieldErrors: { fromDate: expect.any(String) as string },
    });
  });
});

describe('proposeParty', () => {
  const party = (id: string, over: object = {}) => ({
    id,
    kind: 'NOMINEE',
    fullName: `Person ${id}`,
    relationship: 'Spouse',
    contact: '*********0102',
    allocationPercent: '50.00',
    dateOfBirth: '02-05-1985',
    guardianName: null,
    guardianContact: null,
    identificationType: null,
    identificationNumber: null,
    ...over,
  });
  const PHONE = '+254700000102';
  const shown = (id: string, share = '50.00') => ({
    ...blankParty('NOMINEE'),
    fullName: `Person ${id}`,
    relationship: 'Spouse',
    dateOfBirth: '1985-05-02',
    share,
  });

  beforeEach(() => {
    getMemberRelatedParties.mockResolvedValue({
      rowVersion: 4,
      parties: [party(A), party(B)],
    });
  });

  it('changes one share and the others with it, and leaves what is hidden out', async () => {
    const values = { parties: [shown(A, '70'), shown(B, '30')] };
    const form = sent(values, { entryId: A, own: '0', part: 'share', shares: '1' });
    await expect(proposeParty(null, form)).rejects.toThrow('/changes/');
    expect(proposed()).toMatchObject({
      related_parties: [],
      amended_related_parties: [
        { related_party_id: A, party: { full_name: `Person ${A}`, allocation_percent: '70' } },
        { related_party_id: B, party: { full_name: `Person ${B}`, allocation_percent: '30' } },
      ],
      kept_related_party_ids: [],
    });
    expect(JSON.stringify(proposed())).not.toContain('"contact"');
  });

  it('leaves what the form doesn’t show of somebody as it is on record', async () => {
    const values = { parties: [shown(A), { ...shown(B, '40'), fullName: 'New name' }] };
    const form = sent(values, { entryId: B, own: '1', part: 'person' });
    await expect(proposeParty(null, form)).rejects.toThrow('/changes/');
    expect(proposed()).toMatchObject({
      amended_related_parties: [
        { related_party_id: B, party: { full_name: 'New name', allocation_percent: '50.00' } },
      ],
      kept_related_party_ids: [A],
    });
  });

  it('adds somebody, or takes them off', async () => {
    const kin = { ...blankParty('NEXT_OF_KIN'), fullName: 'Kin', relationship: 'Son' };
    const adding = sent({ parties: [shown(A), shown(B), kin] }, { own: '2' });
    await expect(proposeParty(null, adding)).rejects.toThrow('/changes/');
    expect(proposed()).toMatchObject({
      related_parties: [{ full_name: 'Kin' }],
      amended_related_parties: [],
      kept_related_party_ids: [A, B],
    });
    const removing = sent(
      { parties: [shown(B, '100')] },
      { entryId: A, own: '-1', removes: '1', shares: '1' },
    );
    await expect(proposeParty(null, removing)).rejects.toThrow('/changes/');
    expect(proposed()).toMatchObject({
      related_parties: [],
      amended_related_parties: [{ related_party_id: B, party: { allocation_percent: '100' } }],
      kept_related_party_ids: [],
    });
  });

  it('takes a refusal to the person on the page, wherever they are in it', async () => {
    refuse('member.related_party_contact_invalid', 'related_parties[0]');
    const values = { parties: [shown(A), { ...shown(B), contact: PHONE }] };
    const form = sent(values, { entryId: B, own: '1', part: 'share' });
    expect(await proposeParty(null, form)).toMatchObject({
      fieldErrors: { 'parties.1.contact': expect.any(String) as string },
    });
  });
});
