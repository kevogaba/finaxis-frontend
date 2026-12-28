import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';
import { permissionScopes } from '@/test/permission-scopes';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';

const {
  getAdmissionFee,
  getLatestExit,
  getLatestReview,
  getLatestStatusRequest,
  getMember,
  getMemberIdentifiers,
  getMemberReadiness,
  getMemberRelatedParties,
  getProfile,
  getReviewReadiness,
  pathname,
  redirect,
  switchForOwn,
} = vi.hoisted(() => ({
  getAdmissionFee: vi.fn(),
  getLatestExit: vi.fn(),
  getLatestReview: vi.fn(),
  getLatestStatusRequest: vi.fn(),
  getMember: vi.fn(),
  getMemberReadiness: vi.fn(),
  getMemberIdentifiers: vi.fn(),
  getMemberRelatedParties: vi.fn(),
  getProfile: vi.fn(),
  getReviewReadiness: vi.fn(),
  pathname: vi.fn<() => string>(),
  redirect: vi.fn(),
  switchForOwn: vi.fn(),
}));

const MEMBER = '1e000000-0000-4000-8000-000000000001';
const ME = '0a000000-0000-4000-8000-000000000001';
const HEAD_OFFICE = '08000000-0000-4000-8000-000000000001';

vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: (to: string) => redirect(to) as unknown,
  usePathname: () => pathname(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/modules/members/record/member-record-service', () => ({
  getMember: (...args: unknown[]) => getMember(...args) as unknown,
  getMemberIdentifiers: (...args: unknown[]) => getMemberIdentifiers(...args) as unknown,
  getMemberRelatedParties: () => getMemberRelatedParties() as unknown,
  getMemberReadiness: () => getMemberReadiness() as unknown,
  getMemberSignatories: () => Promise.resolve({ signatories: [], satisfied: false }),
  getMemberDocuments: () => Promise.resolve({ rowVersion: 0, documents: [] }),
  getMemberEmployments: () => Promise.resolve({ masked: false, employments: [] }),
}));
vi.mock('@/modules/members/admission/fee-service', () => ({
  getAdmissionFee: () => getAdmissionFee() as unknown,
}));
vi.mock('@/modules/members/kyc/kyc-service', () => ({
  getLatestReview: () => getLatestReview() as unknown,
  getReviewReadiness: () => getReviewReadiness() as unknown,
}));
vi.mock('@/modules/members/status/status-service', () => ({
  getLatestStatusRequest: () => getLatestStatusRequest() as unknown,
}));
vi.mock('@/modules/members/exits/exit-service', () => ({
  getLatestExit: () => getLatestExit() as unknown,
  readExitSwitch: () => Promise.resolve('on'),
}));
vi.mock('@/modules/administration/settings/settings-service', () => ({
  switchForOwn: (...args: unknown[]) => switchForOwn(...args) as unknown,
}));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getProfile() as unknown,
}));

const { default: MemberRecordLayout, metadata } = await import('./layout');

const record = {
  id: MEMBER,
  memberNumber: 'GF-000001',
  memberType: 'INDIVIDUAL',
  status: 'DORMANT',
  homeBranchId: HEAD_OFFICE,
  homeBranchName: 'Head Office',
  createdBy: ME,
  submittedBy: null,
  pendingChangeId: null,
  erasedAt: null,
  admittedOn: '12-01-2026',
  displayName: 'Achieng Sample',
  preferredLanguage: 'en',
  person: null,
  addresses: [],
  createdAt: '2026-01-12T08:30:00Z',
  updatedAt: '2026-01-12T08:30:00Z',
  rowVersion: 3,
};

async function show(memberId = MEMBER) {
  return renderWithProviders(
    await MemberRecordLayout({
      children: <p>Open tab</p>,
      params: Promise.resolve({ memberId }),
    }),
  );
}

const tabNames = (nav = 'Member record sections') =>
  within(screen.getByRole('navigation', { name: nav }))
    .getAllByRole('tab')
    .map(({ textContent }) => textContent);

const refusal = (status: number, code: string) =>
  new BackendApiError(status, { code, requestId: 'req-1' });

const holding = (...codes: string[]) => ({
  kind: 'resolved',
  context: { organization: { id: 'org-1' } },
  profile: { user_id: ME, permissions: codes, permission_scopes: permissionScopes(codes) },
});
const CAPTURE = ['member.view', 'member.capture'];

describe('MemberRecordLayout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pathname.mockReturnValue(`/members/${MEMBER}`);
    switchForOwn.mockResolvedValue('on');
    getLatestReview.mockResolvedValue(null);
    getReviewReadiness.mockResolvedValue({ requirements: [], blockedBy: [] });
    getLatestExit.mockResolvedValue(null);
    getLatestStatusRequest.mockResolvedValue(null);
    getProfile.mockResolvedValue(holding('member.view'));
    getMemberIdentifiers.mockResolvedValue({ masked: true, identifiers: [] });
    getMember.mockResolvedValue(record);
    getMemberRelatedParties.mockResolvedValue({ masked: false, parties: [] });
  });

  it('names the member once, with their number, type, branch and status', async () => {
    await show();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Achieng Sample' })).toBeInTheDocument();
    expect(screen.getByText('GF-000001 · Individual · Head Office')).toBeInTheDocument();
    expect(screen.getByText('Dormant')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the register' })).toHaveAttribute(
      'href',
      '/members?status=DORMANT',
    );
    expect(tabNames()).toEqual(['Overview', 'Profile', 'KYC', 'Changes', 'History']);
    expect(screen.getByText('Open tab')).toBeInTheDocument();
  });

  it('groups the sections of a member', async () => {
    for (const [path, nav, sections] of [
      [
        'signs-for',
        'Profile',
        [
          'Addresses',
          'Identity and contacts',
          'Employment',
          'Next of kin and nominees',
          'Signs for',
        ],
      ],
      ['consents', 'KYC', ['Documents', 'KYC reviews', 'Consent']],
      ['exits', 'Changes', ['Details', 'Status changes', 'Exits']],
    ] as const) {
      pathname.mockReturnValue(`/members/${MEMBER}/${path}`);
      const { unmount } = await show();
      expect(tabNames(nav)).toEqual(sections);
      unmount();
    }
  });

  it('counts what waits for a decision on its Changes tab', async () => {
    getMember.mockResolvedValue({ ...record, pendingChangeId: 'c-1' });
    getLatestStatusRequest.mockResolvedValue({
      id: 's-1',
      kind: 'REACTIVATE',
      status: 'PENDING',
      requestedBy: 'u-9',
      rowVersion: 0,
    });
    await show();
    expect(screen.getByRole('tab', { name: 'Changes 2 waiting' })).toBeInTheDocument();
  });

  it('says that a change waits, and has no changes before admission', async () => {
    const { unmount } = await show();
    expect(screen.queryByText(/waiting for a second person/)).not.toBeInTheDocument();
    unmount();
    getMember.mockResolvedValue({ ...record, pendingChangeId: 'c-1' });
    const pending = await show();
    expect(screen.getByText(/waiting for a second person/)).toBeInTheDocument();
    pending.unmount();
    getMember.mockResolvedValue({ ...record, status: 'REJECTED', admittedOn: null });
    pathname.mockReturnValue(`/members/${MEMBER}/documents`);
    await show();
    expect(tabNames()).toEqual(['Overview', 'Profile', 'KYC', 'History']);
    expect(tabNames('KYC')).toEqual(['Documents', 'Consent']);
    expect(getLatestReview).toHaveBeenCalledTimes(2);
  });

  it('puts the open KYC review in the header on its own tab alone', async () => {
    getProfile.mockResolvedValue(holding('member.view', 'member.capture', 'member_status.change'));
    getLatestReview.mockResolvedValue({
      id: 'r-1',
      rowVersion: 0,
      status: 'DUE',
      submittedBy: null,
    });
    const overview = await show();
    expect(screen.queryByRole('button', { name: 'Submit review' })).not.toBeInTheDocument();
    overview.unmount();
    pathname.mockReturnValue(`/members/${MEMBER}/kyc-reviews`);
    await show();
    expect(screen.getByRole('button', { name: 'Submit review' })).toBeInTheDocument();
    // What can be asked for on every tab is still asked for here.
    expect(screen.getByRole('button', { name: /^More actions/ })).toBeInTheDocument();
  });

  it('leaves Submit out while the platform says the review still needs something', async () => {
    getProfile.mockResolvedValue(holding(...CAPTURE));
    getLatestReview.mockResolvedValue({ id: 'r-1', rowVersion: 0, status: 'DUE' });
    getReviewReadiness.mockResolvedValue({
      requirements: [{ code: 'member.document_required', section: 'DOCUMENTS', item: 'PHOTO' }],
      blockedBy: [],
    });
    pathname.mockReturnValue(`/members/${MEMBER}/kyc-reviews`);
    await show();
    expect(screen.queryByRole('button', { name: 'Submit review' })).not.toBeInTheDocument();
  });

  const menu = async () => {
    await userEvent.setup().click(screen.getByRole('button', { name: /^More actions/ }));
    return screen.getAllByRole('menuitem').map(({ textContent }) => textContent);
  };

  it('asks for a status change or an exit from any tab, until one waits', async () => {
    getProfile.mockResolvedValue(holding('member.view', 'member_status.change'));
    const asks = await show();
    expect(await menu()).toEqual(['Record an exit', 'Reactivate member']);
    asks.unmount();
    const waiting = { id: 's-1', kind: 'REACTIVATE', status: 'PENDING', requestedBy: 'u-9' };
    getLatestStatusRequest.mockResolvedValue({ ...waiting, rowVersion: 0 });
    const waits = await show();
    expect(screen.queryByRole('button', { name: /^More actions/ })).not.toBeInTheDocument();
    expect(screen.getByText(/A request to reactivate this member is waiting/)).toBeInTheDocument();
    waits.unmount();
    // A failed read is on the tab, and never "nothing waits".
    getLatestStatusRequest.mockRejectedValue(new BackendApiError(503, { code: null }));
    await show();
    expect(screen.queryByRole('button', { name: /^More actions/ })).not.toBeInTheDocument();
  });

  it('says that the member is leaving, reading the exit only then', async () => {
    const before = await show();
    expect(getLatestExit).not.toHaveBeenCalled();
    before.unmount();
    getMember.mockResolvedValue({ ...record, status: 'EXITING' });
    getLatestExit.mockResolvedValue({
      id: 'e-1',
      kind: 'VOLUNTARY',
      status: 'REQUESTED',
      withdrawal: null,
      requestedBy: 'u-2',
      makerIds: ['u-2'],
      effectiveOn: '12-01-2027',
      daysRemaining: 12,
      previousStatus: 'DORMANT',
      rowVersion: 0,
    });
    await show();
    expect(screen.getByText(/takes effect on 12 Jan 2027/)).toBeInTheDocument();
  });

  it('has a group’s next of kin only where somebody is recorded, and never its employment', async () => {
    pathname.mockReturnValue(`/members/${MEMBER}/addresses`);
    getMember.mockResolvedValue({ ...record, memberType: 'GROUP', person: null });
    getMemberRelatedParties.mockResolvedValue({ parties: [{ kind: 'NOMINEE' }] });
    await show();
    expect(screen.getByRole('tab', { name: 'Next of kin and nominees' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Employment' })).not.toBeInTheDocument();
  });

  it('has no employment or next of kin for a company', async () => {
    pathname.mockReturnValue(`/members/${MEMBER}/addresses`);
    getMember.mockResolvedValue({ ...record, memberType: 'CORPORATE', person: null });
    getMemberRelatedParties.mockResolvedValue({ parties: [] });
    await show();
    expect(screen.queryByRole('tab', { name: /Next of kin/ })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Signatories' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Signs for' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Employment' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Addresses' })).toBeInTheDocument();
  });

  it('leaves out a number not issued yet', async () => {
    getMember.mockResolvedValue({ ...record, memberNumber: null, status: 'DRAFT' });
    await show();
    expect(screen.getByText('Individual · Head Office')).toBeInTheDocument();
  });

  describe('of a draft', () => {
    const person = { dateOfBirth: null };
    const next = () => screen.queryByRole('link', { name: 'Add personal details' });

    beforeEach(() => {
      getMember.mockResolvedValue({ ...record, memberNumber: null, status: 'DRAFT', person });
      getProfile.mockResolvedValue(holding(...CAPTURE));
      getMemberReadiness.mockRejectedValue(new Error('down'));
    });

    it('leads its author to the first thing the platform still asks for', async () => {
      getMemberReadiness.mockResolvedValue({
        requirements: [{ code: 'member.address_required', section: 'ADDRESS', item: null }],
        warnings: [],
        blockedBy: [],
      });
      await show();
      expect(screen.getByRole('link', { name: 'Add addresses' })).toHaveAttribute(
        'href',
        `/members/${MEMBER}/edit/addresses`,
      );
    });

    it('goes back to the applications, and leads its author on when the platform can’t say', async () => {
      await show();
      expect(screen.getByRole('link', { name: 'Back to applications' })).toHaveAttribute(
        'href',
        '/members/applications',
      );
      expect(next()).toHaveAttribute('href', `/members/${MEMBER}/edit/personal`);
    });

    it.each([
      [[], true],
      [['regulatory.parameter_missing'], false],
    ])('offers its author Submit once nothing is missing (%j)', async (blockedBy, offered) => {
      getMemberReadiness.mockResolvedValue({ requirements: [], warnings: [], blockedBy });
      await show();
      expect(screen.queryAllByRole('button', { name: 'Submit application' })).toHaveLength(
        offered ? 1 : 0,
      );
    });

    it('tells another person who captures that it is not theirs', async () => {
      getMember.mockResolvedValue({ ...record, status: 'DRAFT', person, createdBy: 'other' });
      await show();
      expect(
        screen.getByText('Only the person who started this application can change it.'),
      ).toBeInTheDocument();
      expect(next()).not.toBeInTheDocument();
    });

    it('tells its author at All branches to choose the branch', async () => {
      getProfile.mockResolvedValue({
        kind: 'resolved',
        context: { organization: { id: 'org-1' } },
        profile: {
          user_id: ME,
          permissions: ['member.view'],
          permission_scopes: permissionScopes(CAPTURE, ['member.capture'], [HEAD_OFFICE]),
        },
      });
      await show();
      expect(
        screen.getByText('To change this application, choose its branch at the top of the page.'),
      ).toBeInTheDocument();
      expect(next()).not.toBeInTheDocument();
    });

    it('says nothing to a reader without the code, and does not read the identifiers', async () => {
      getProfile.mockResolvedValue(holding('member.view'));
      await show();
      expect(screen.queryByText(/Only the person who started/)).not.toBeInTheDocument();
      expect(next()).not.toBeInTheDocument();
      expect(getMemberIdentifiers).not.toHaveBeenCalled();
      expect(getMemberReadiness).not.toHaveBeenCalled();
    });
  });

  it('keeps the member’s name out of the page title', () => {
    expect(metadata.title).toBe('Member record');
  });

  it('says so when the member is another branch’s', async () => {
    getMember.mockRejectedValue(refusal(403, 'forbidden'));
    await show();
    expect(screen.getByText("You don't have access to this member.")).toBeInTheDocument();
    expect(screen.queryByText('Open tab')).not.toBeInTheDocument();
  });

  it('is a missing page for an unknown member or a malformed id', async () => {
    getMember.mockRejectedValue(refusal(404, 'resource_not_found'));
    await expect(show()).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(show('nope')).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('explains protected details that cannot be opened, with the reference', async () => {
    getMember.mockRejectedValue(refusal(409, 'data_keys.unavailable'));
    await show();
    expect(
      screen.getByText("This member's protected details can't be opened right now."),
    ).toBeInTheDocument();
    expect(screen.getByText('Reference: req-1')).toBeInTheDocument();
  });

  describe('of a submitted application', () => {
    const VERIFY = ['member.view', 'member_identity.verify'];
    const OTHER = '0a000000-0000-4000-8000-000000000002';
    const number = (verificationStatus: string) => ({
      masked: true,
      identifiers: [
        { type: 'NATIONAL_ID', verificationStatus },
        { type: 'PHONE', verificationStatus: 'UNVERIFIED' },
      ],
    });
    beforeEach(() => {
      getProfile.mockResolvedValue(holding(...VERIFY));
      getMember.mockResolvedValue({
        ...record,
        memberNumber: null,
        status: 'SUBMITTED',
        createdBy: OTHER,
        submittedBy: OTHER,
      });
    });

    it('leads a second person to the numbers to check', async () => {
      getMemberIdentifiers.mockResolvedValue(number('UNVERIFIED'));
      await show();
      expect(screen.getByRole('link', { name: 'Check identity numbers' })).toHaveAttribute(
        'href',
        `/members/${MEMBER}/identity`,
      );
      expect(screen.queryByRole('button', { name: 'Complete checks' })).not.toBeInTheDocument();
    });

    it('offers to complete the checks once every number is verified', async () => {
      getMemberIdentifiers.mockResolvedValue(number('VERIFIED'));
      await show();
      expect(screen.getByRole('button', { name: 'Complete checks' })).toBeInTheDocument();
    });

    it('offers neither to who submitted it', async () => {
      getMember.mockResolvedValue({
        ...record,
        status: 'SUBMITTED',
        createdBy: OTHER,
        submittedBy: ME,
      });
      await show();
      expect(getMemberIdentifiers).not.toHaveBeenCalled();
      expect(screen.queryByRole('link', { name: 'Check identity numbers' })).toBeNull();
      expect(switchForOwn).toHaveBeenCalledWith(true, 'identity_verification', expect.anything());
    });

    it('leads them there too once the society turned that check off', async () => {
      switchForOwn.mockImplementation((own: boolean, kind: string) =>
        Promise.resolve(own && kind === 'identity_verification' ? 'off' : 'on'),
      );
      getMember.mockResolvedValue({ ...record, status: 'SUBMITTED', submittedBy: ME });
      getMemberIdentifiers.mockResolvedValue(number('UNVERIFIED'));
      await show();
      expect(screen.getByRole('link', { name: 'Check identity numbers' })).toBeInTheDocument();
    });
  });

  describe('of an approved application', () => {
    const OTHER = '0a000000-0000-4000-8000-000000000002';
    const fee = {
      state: 'DUE',
      amount: '500.00',
      currencyCode: 'KES',
      problems: [] as string[],
      warnings: [],
    };
    const admit = () => screen.queryByRole('button', { name: 'Admit as a member' });
    beforeEach(() => {
      getProfile.mockResolvedValue(holding('member.view', 'member.approve'));
      getMember.mockResolvedValue({
        ...record,
        memberNumber: null,
        status: 'APPROVED',
        createdBy: OTHER,
        submittedBy: OTHER,
      });
    });

    it('offers to admit the applicant, and says what is posted', async () => {
      getAdmissionFee.mockResolvedValue(fee);
      await show();
      fireEvent.click(admit() ?? document.body);
      expect(await screen.findByText(/The entrance fee of KES.500\.00 is posted/)).toBeVisible();
    });

    it('says what stops the admission in place of offering it', async () => {
      getAdmissionFee.mockResolvedValue({
        ...fee,
        problems: ['member.admission_branch_not_selected'],
      });
      await show();
      expect(admit()).not.toBeInTheDocument();
      expect(screen.getByText(/choose their home branch at the top of the page/)).toBeVisible();
    });

    it('still offers it when the fee can’t be read', async () => {
      getAdmissionFee.mockRejectedValue(refusal(500, 'internal_error'));
      await show();
      expect(admit()).toBeInTheDocument();
    });
  });
});
