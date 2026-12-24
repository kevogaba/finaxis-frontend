import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, waitFor, within } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import type {
  Adoption,
  TemplateAccount,
} from '@/modules/accounting/chart-templates/template-contract';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';

const mocks = vi.hoisted(() => ({
  getCurrentContextProfile: vi.fn(),
  listOfferedTemplates: vi.fn(),
  listTemplateAccounts: vi.fn(),
  listAdoptions: vi.fn(),
  getAdoption: vi.fn(),
  readRequestState: vi.fn(),
  templateLanguages: vi.fn(),
  requestTemplateAction: vi.fn(),
  decideAdoptionAction: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  }),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: mocks.getCurrentContextProfile,
}));
vi.mock('@/modules/accounting/chart-templates/template-service', () => ({
  listOfferedTemplates: mocks.listOfferedTemplates,
  listTemplateAccounts: mocks.listTemplateAccounts,
  listAdoptions: mocks.listAdoptions,
  getAdoption: mocks.getAdoption,
  readRequestState: mocks.readRequestState,
  templateLanguages: mocks.templateLanguages,
}));
vi.mock('@/modules/accounting/chart-templates/template-actions', () => ({
  requestTemplateAction: mocks.requestTemplateAction,
  decideAdoptionAction: mocks.decideAdoptionAction,
}));
vi.mock('@/lib/api/lookups', () => ({
  getOrganisationTimeZone: () => Promise.resolve('Africa/Nairobi'),
  resolveUserNames: () => Promise.resolve(new Map([['maker', 'Ama Accountant']])),
}));
vi.mock('@/lib/api/load', async () => {
  const { describeProblem } = await import('@/lib/api/problem');
  return {
    load: async <T,>(promise: Promise<T>) => {
      try {
        return { ok: true as const, value: await promise };
      } catch (error) {
        return { ok: false as const, problem: describeProblem(error) };
      }
    },
  };
});
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  redirect: mocks.redirect,
  notFound: mocks.notFound,
  usePathname: () => '/accounting/accounts/templates',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const { default: TemplatesPage } = await import('../(tabs)/templates/page');
const { default: TemplatePage } = await import('./[templateId]/page');
const { default: AdoptionPage } = await import('./requests/[adoptionId]/page');

const TEMPLATE = '11111111-1111-4111-8111-111111111111';
const REQUEST = '22222222-2222-4222-8222-222222222222';
const VIEW = ['gl_account.view'];
const ADOPT = [...VIEW, 'chart_template.adopt'];
const APPROVE = [...VIEW, 'chart_template.approve'];
const EMPTY_CHART = { pending: null, approved: null, chartStarted: false };

const template = {
  id: TEMPLATE,
  code: 'SACCO-GENERIC',
  versionNumber: 1,
  name: 'Generic SACCO chart (provisional)',
  effectiveFrom: '01-01-2026',
};
const adoption = (overrides: Partial<Adoption> = {}): Adoption => ({
  id: REQUEST,
  templateId: TEMPLATE,
  languageCode: 'en',
  status: 'PENDING_APPROVAL',
  accountCount: null,
  statusReason: null,
  createdBy: 'maker',
  createdAt: '2026-12-01T08:00:00Z',
  decidedBy: null,
  decidedAt: null,
  ...overrides,
});
const account: TemplateAccount = {
  code: '100010',
  parentCode: '100000',
  accountClass: 'ASSET',
  usage: 'POSTABLE',
  isContraAccount: false,
  manualPostingAllowed: false,
  controlSubledgerKind: 'TELLER_CASH',
  designation: null,
  balanceWatch: null,
  names: { en: 'Cash in tills' },
  lines: [{ scheme: 'CASH_FLOW', lineCode: 'CF_CASH' }],
};
const pageOf = <T,>(items: T[], totalItems = items.length) => ({
  items,
  page: {
    number: 0,
    size: 20,
    totalItems,
    totalPages: Math.ceil(totalItems / 20),
    hasNext: false,
    hasPrevious: false,
  },
});
const refuse = (status: number, code: string) => new BackendApiError(status, { code });

function signIn(codes: string[], userId = 'maker') {
  mocks.getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: { user_id: userId, permissions: codes, permission_scopes: permissionScopes(codes) },
    context: { organization: { id: 'org' } },
  });
}
const showTab = async (query: Record<string, string> = {}) =>
  renderWithProviders(<>{await TemplatesPage({ searchParams: Promise.resolve(query) })}</>);
const showTemplate = async (query: Record<string, string> = {}, templateId = TEMPLATE) =>
  renderWithProviders(
    <>
      {await TemplatePage({
        params: Promise.resolve({ templateId }),
        searchParams: Promise.resolve(query),
      })}
    </>,
  );
const showRequest = async () =>
  renderWithProviders(
    <>
      {await AdoptionPage({
        params: Promise.resolve({ adoptionId: REQUEST }),
        searchParams: Promise.resolve({}),
      })}
    </>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listOfferedTemplates.mockResolvedValue(pageOf([template]));
  mocks.listTemplateAccounts.mockResolvedValue(pageOf([account], 154));
  mocks.listAdoptions.mockResolvedValue(pageOf([]));
  mocks.getAdoption.mockResolvedValue(adoption());
  mocks.readRequestState.mockResolvedValue(EMPTY_CHART);
  mocks.templateLanguages.mockResolvedValue({ codes: ['en'], defaultCode: 'en', complete: true });
  mocks.decideAdoptionAction.mockResolvedValue({ ok: true });
});

describe('templates tab', () => {
  it('lists the offered templates and the requests', async () => {
    signIn(VIEW);
    mocks.listAdoptions.mockResolvedValue(pageOf([adoption()]));
    await showTab();
    const offered = screen.getByRole('table', { name: 'Templates on offer' });
    expect(within(offered).getByRole('link', { name: template.name })).toHaveAttribute(
      'href',
      `/accounting/accounts/templates/${TEMPLATE}`,
    );
    const requests = screen.getByRole('table', { name: 'Requests' });
    expect(within(requests).getByRole('link', { name: template.name })).toHaveAttribute(
      'href',
      `/accounting/accounts/templates/requests/${REQUEST}`,
    );
    expect(within(requests).getByText('Pending approval')).toBeVisible();
  });

  it('says why no template is on offer, and that nothing was requested', async () => {
    signIn(VIEW);
    mocks.listOfferedTemplates.mockResolvedValue(pageOf([]));
    await showTab();
    expect(screen.getByText('No templates on offer')).toBeVisible();
    expect(screen.getByText('No requests yet')).toBeVisible();
  });

  it('keeps the requests when the offered templates fail', async () => {
    signIn(VIEW);
    mocks.listOfferedTemplates.mockRejectedValue(refuse(500, 'internal_error'));
    mocks.listAdoptions.mockResolvedValue(pageOf([adoption()]));
    await showTab();
    expect(screen.getByRole('table', { name: 'Requests' })).toBeVisible();
    expect(screen.getByRole('link', { name: /^Template 11111111/ })).toBeVisible();
  });

  it('refuses a reader without the chart before any read', async () => {
    signIn(['journal.view']);
    await showTab();
    expect(screen.getByText(/don't have/i)).toBeInTheDocument();
    expect(mocks.listOfferedTemplates).not.toHaveBeenCalled();
  });

  it('goes back to the first page when the platform refuses the page', async () => {
    signIn(VIEW);
    mocks.listAdoptions.mockRejectedValue(refuse(422, 'accounting.history_page_invalid'));
    await expect(showTab({ page: '3', status: 'APPROVED' })).rejects.toThrow(
      'NEXT_REDIRECT /accounting/accounts/templates?status=APPROVED',
    );
  });
});

describe('template page', () => {
  it('shows the accounts, and what is special about each', async () => {
    signIn(VIEW);
    await showTemplate();
    const table = screen.getByRole('table', { name: 'Accounts in this template' });
    expect(within(table).getByText('Cash in tills')).toBeVisible();
    expect(within(table).getByText('Control account: Teller cash')).toBeVisible();
    expect(within(table).getByText('Cash flow statement: CF_CASH')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Request this chart' })).toBeNull();
  });

  it('requests it in the language shown, after saying what an approval does', async () => {
    signIn(ADOPT);
    mocks.templateLanguages.mockResolvedValue({
      codes: ['en', 'sw'],
      defaultCode: 'en',
      complete: true,
    });
    mocks.listTemplateAccounts.mockResolvedValue(
      pageOf([{ ...account, names: { sw: 'Fedha' } }], 190),
    );
    mocks.requestTemplateAction.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    await showTemplate({ language: 'sw' });
    expect(mocks.listTemplateAccounts).toHaveBeenCalledWith(
      TEMPLATE,
      expect.objectContaining({ language: 'sw' }),
    );
    await user.click(screen.getByRole('button', { name: 'Request this chart' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('190 accounts, named in Swahili');
    expect(dialog).toHaveTextContent('fiscal calendar');
    await user.click(within(dialog).getByRole('button', { name: 'Send request' }));
    await waitFor(() => {
      expect(mocks.requestTemplateAction).toHaveBeenCalledOnce();
    });
    expect(mocks.requestTemplateAction.mock.calls[0]?.slice(0, 2)).toEqual([TEMPLATE, 'sw']);
  });

  it.each([
    [{ ...EMPTY_CHART, chartStarted: true }, /already has accounts/],
    [{ ...EMPTY_CHART, pending: adoption() }, /waiting for approval/],
    [{ ...EMPTY_CHART, approved: adoption({ status: 'APPROVED' }) }, /already adopted/],
  ])('offers no request, and says why, when one would be refused', async (state, message) => {
    signIn(ADOPT);
    mocks.readRequestState.mockResolvedValue(state);
    await showTemplate();
    expect(screen.queryByRole('button', { name: 'Request this chart' })).toBeNull();
    expect(screen.getByText(message)).toBeVisible();
  });

  it("says when only English is offered because the languages can't be read", async () => {
    signIn(ADOPT);
    mocks.templateLanguages.mockResolvedValue({
      codes: ['en'],
      defaultCode: 'en',
      complete: false,
    });
    await showTemplate();
    expect(screen.getByText(/Only English is shown/)).toBeVisible();
  });

  it('is not found when the pack no longer offers it, or the id is malformed', async () => {
    signIn(VIEW);
    await expect(showTemplate({}, 'nope')).rejects.toThrow('NEXT_NOT_FOUND');
    mocks.listTemplateAccounts.mockRejectedValue(
      refuse(404, 'accounting.chart_template_not_found'),
    );
    await expect(showTemplate()).rejects.toThrow('NEXT_NOT_FOUND');
  });
});

describe('request page', () => {
  it('lets a second person approve, with the accounts on the page', async () => {
    signIn(APPROVE, 'checker');
    const user = userEvent.setup();
    await showRequest();
    expect(screen.getByRole('table', { name: 'Accounts in this template' })).toBeVisible();
    // The language is settled, so there is nothing to filter.
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('154 accounts');
    expect(dialog).toHaveTextContent("can't be undone");
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));
    await waitFor(() => {
      expect(mocks.decideAdoptionAction).toHaveBeenCalledOnce();
    });
    expect(mocks.decideAdoptionAction.mock.calls[0]?.slice(0, 2)).toEqual([REQUEST, 'approve']);
  });

  it('asks for a reason to reject', async () => {
    signIn(APPROVE, 'checker');
    const user = userEvent.setup();
    await showRequest();
    await user.click(screen.getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByRole('textbox', { name: 'Reason' })).toBeRequired();
  });

  it('lets the requester withdraw and says who must approve', async () => {
    signIn([...ADOPT, ...APPROVE]);
    await showRequest();
    expect(screen.getByRole('button', { name: 'Withdraw' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.getByText(/someone else must approve it/)).toBeVisible();
  });

  it("offers no approval when the accounts can't be shown, but still a rejection", async () => {
    signIn(APPROVE, 'checker');
    mocks.listTemplateAccounts.mockRejectedValue(
      refuse(404, 'accounting.chart_template_not_found'),
    );
    await showRequest();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeVisible();
    expect(screen.getByText(/can't be approved/)).toBeVisible();
  });

  it('shows what an approval created, and reads no template', async () => {
    signIn(VIEW);
    mocks.getAdoption.mockResolvedValue(
      adoption({
        status: 'APPROVED',
        accountCount: 154,
        decidedBy: 'checker',
        decidedAt: '2026-12-02T08:00:00Z',
      }),
    );
    await showRequest();
    expect(screen.getByText('154')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open the chart of accounts' })).toBeVisible();
    expect(mocks.listTemplateAccounts).not.toHaveBeenCalled();
  });

  it('shows why a request was rejected', async () => {
    signIn(VIEW);
    mocks.getAdoption.mockResolvedValue(
      adoption({
        status: 'REJECTED',
        statusReason: 'Use the Swahili names',
        decidedBy: 'checker',
        decidedAt: '2026-12-02T08:00:00Z',
      }),
    );
    await showRequest();
    expect(screen.getByText('Use the Swahili names')).toBeVisible();
  });

  it('is not found when the platform does not know it', async () => {
    signIn(VIEW);
    mocks.getAdoption.mockRejectedValue(
      refuse(404, 'accounting.chart_template_adoption_not_found'),
    );
    await expect(showRequest()).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
