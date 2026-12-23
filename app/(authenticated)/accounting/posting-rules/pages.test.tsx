import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import type {
  RuleVersion,
  VersionSummary,
} from '@/modules/accounting/posting-rules/posting-rule-contract';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';

const { service, getCurrentContextProfile, getBusinessDate, redirect, notFound } = vi.hoisted(
  () => ({
    service: {
      listPostingRules: vi.fn(),
      getPostingRule: vi.fn(),
      listRuleVersions: vi.fn(),
      getRuleVersion: vi.fn(),
      ruleAccounts: vi.fn(),
      legAccountOptions: vi.fn(),
      ruleFunctionalCurrency: vi.fn(),
      approvedMappingSets: vi.fn(),
    },
    getCurrentContextProfile: vi.fn(),
    getBusinessDate: vi.fn(),
    redirect: vi.fn((to: string) => {
      throw new Error(`NEXT_REDIRECT ${to}`);
    }),
    notFound: vi.fn(() => {
      throw new Error('NEXT_NOT_FOUND');
    }),
  }),
);
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile }));
vi.mock('@/modules/accounting/posting-rules/posting-rule-service', () => service);
vi.mock('@/modules/accounting/posting-rules/posting-rule-actions', () => ({
  createPostingRuleAction: vi.fn(),
  createRuleVersionAction: vi.fn(),
  amendRuleVersionAction: vi.fn(),
  submitRuleVersionAction: vi.fn(),
  approveRuleVersionAction: vi.fn(),
  rejectOrCancelRuleVersionAction: vi.fn(),
  retireRuleVersionAction: vi.fn(),
}));
vi.mock('@/modules/accounting/posting-rules/simulation-actions', () => ({
  previewVersionAction: vi.fn(),
  dryRunAction: vi.fn(),
}));
vi.mock('@/modules/administration/business-date/business-date-service', () => ({
  getBusinessDate,
}));
vi.mock('@/lib/api/lookups', () => ({
  getOrganisationTimeZone: () => Promise.resolve('Africa/Nairobi'),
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
  redirect,
  notFound,
  usePathname: () => '/accounting/posting-rules',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const { default: ListPage } = await import('./page');
const { default: RulePage } = await import('./[ruleId]/page');
const { default: NewVersionPage } = await import('./[ruleId]/versions/new/page');
const { default: VersionPage } = await import('./[ruleId]/versions/[versionId]/page');
const { default: EditPage } = await import('./[ruleId]/versions/[versionId]/edit/page');
const { default: SubmitPage } = await import('./[ruleId]/versions/[versionId]/submit/page');
const { default: PreviewPage } = await import('./[ruleId]/versions/[versionId]/preview/page');
const { default: DryRunPage } = await import('./dry-run/page');

const RULE = '11111111-1111-4111-8111-111111111111';
const VERSION = '22222222-2222-4222-8222-222222222222';
const VIEW = ['posting_rule.view'];
const MAKER = [...VIEW, 'posting_rule.create', 'posting_rule.update', 'posting_rule.submit'];
const CHECKER = [...VIEW, 'posting_rule.approve'];

const rule = {
  id: RULE,
  code: 'DEPOSIT',
  name: 'Cash deposit',
  description: null,
  eventCode: 'SAVINGS_DEPOSIT',
  productClass: null,
  currencyCode: null,
};
const summary = (overrides: Partial<VersionSummary> = {}): VersionSummary => ({
  id: VERSION,
  ruleId: RULE,
  number: 2,
  status: 'ACTIVE',
  effectiveFrom: '01-07-2026',
  effectiveTo: null,
  description: null,
  statusReason: null,
  rowVersion: 2,
  ...overrides,
});
const leg = { accountId: null, accountRole: 'CASH', amountSource: 'PAID', percentage: '100' };
const flags = { isResidual: false, isRounding: false, settlesAtCarrying: false, narrative: null };
const version = (overrides: Partial<VersionSummary> = {}): RuleVersion => ({
  ...summary(overrides),
  legs: [
    { number: 1, side: 'DEBIT', ...leg, ...flags },
    { number: 2, side: 'CREDIT', ...leg, ...flags },
  ],
});

function signIn(codes: string[]) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: { user_id: 'u', permissions: codes, permission_scopes: permissionScopes(codes) },
    context: { organization: { id: 'org' } },
  });
}
const pageOf = <T,>(items: T[], nextCursor: string | null = null) => ({ items, nextCursor });
const ids = { params: Promise.resolve({ ruleId: RULE, versionId: VERSION }) };
const query = (values: Record<string, string> = {}) => ({ searchParams: Promise.resolve(values) });
const showRule = async (values?: Record<string, string>) =>
  renderWithProviders(<>{await RulePage({ ...ids, ...query(values) })}</>);
const showVersion = async () => renderWithProviders(<>{await VersionPage(ids)}</>);

beforeEach(() => {
  vi.clearAllMocks();
  signIn(MAKER);
  service.getPostingRule.mockResolvedValue(rule);
  service.listPostingRules.mockResolvedValue(pageOf([rule]));
  service.listRuleVersions.mockResolvedValue(pageOf([summary()]));
  service.getRuleVersion.mockResolvedValue(version());
  service.ruleAccounts.mockResolvedValue(new Map());
  service.legAccountOptions.mockResolvedValue({
    ok: true,
    value: { accounts: [], truncated: false, hidden: false },
  });
  service.ruleFunctionalCurrency.mockResolvedValue('KES');
  service.approvedMappingSets.mockResolvedValue({ sets: [], truncated: false });
  getBusinessDate.mockResolvedValue({ date: '07-09-2026' });
});

describe('posting rules list', () => {
  it('lists the rules, says nothing uses them yet, and offers New to a maker', async () => {
    const { unmount } = renderWithProviders(<>{await ListPage(query())}</>);
    expect(screen.getByText(/Nothing posts through these rules yet/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'New rule' })).toBeVisible();
    unmount();
    signIn(VIEW);
    renderWithProviders(<>{await ListPage(query())}</>);
    expect(screen.queryByRole('link', { name: 'New rule' })).toBeNull();
  });

  it('shows the first page when the platform refuses the cursor', async () => {
    service.listPostingRules
      .mockRejectedValueOnce(new BackendApiError(400, { code: 'invalid_parameter' }))
      .mockResolvedValueOnce(pageOf([rule]));
    renderWithProviders(<>{await ListPage(query({ cursor: 'bad' }))}</>);
    expect(screen.getByText(/page link is no longer valid/)).toBeVisible();
    expect(service.listPostingRules).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: null }),
    );
  });

  it('tells no rules apart from no match, and refuses a reader without the permission', async () => {
    service.listPostingRules.mockResolvedValue(pageOf([]));
    const { unmount } = renderWithProviders(
      <>{await ListPage(query({ event_code: 'NOTHING' }))}</>,
    );
    expect(screen.getByText('No rule for this event')).toBeVisible();
    unmount();
    signIn(['gl_account.view']);
    service.listPostingRules.mockClear();
    renderWithProviders(<>{await ListPage(query())}</>);
    expect(screen.getByText(/don't have permission/i)).toBeVisible();
    expect(service.listPostingRules).not.toHaveBeenCalled();
  });
});

describe('posting rule record', () => {
  it('says which version is in force today, whatever its status', async () => {
    service.listRuleVersions.mockResolvedValue(
      pageOf([
        summary({ number: 3, effectiveFrom: '01-01-2027' }),
        summary({ id: RULE, status: 'SUPERSEDED', effectiveTo: '31-12-2026' }),
      ]),
    );
    await showRule();
    expect(screen.getByText(/^Version 2 is in force on the business date/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'New version' })).toHaveAttribute(
      'href',
      `/accounting/posting-rules/${RULE}/versions/new?from=${VERSION}`,
    );
  });

  it('warns when nothing is in force, and offers no second version in preparation', async () => {
    service.listRuleVersions.mockResolvedValue(pageOf([summary({ status: 'DRAFT' })]));
    await showRule();
    expect(screen.getByText(/^No version is in force/)).toBeVisible();
    expect(screen.queryByRole('link', { name: 'New version' })).toBeNull();
    expect(screen.getByText(/Version 2 is in preparation/)).toBeVisible();
  });

  it('claims nothing about today when versions or the business date are missing', async () => {
    service.listRuleVersions.mockResolvedValue(
      pageOf([summary({ status: 'RETIRED', effectiveTo: '01-08-2026' })], 'more'),
    );
    const { unmount } = await showRule();
    expect(screen.queryByText(/version is in force/i)).toBeNull();
    unmount();
    getBusinessDate.mockRejectedValue(new BackendApiError(403, { code: 'forbidden' }));
    service.listRuleVersions.mockResolvedValue(pageOf([summary()]));
    await showRule();
    expect(screen.queryByText(/is in force on/)).toBeNull();
  });

  it('still offers no second version in preparation from a later page', async () => {
    const draft = summary({ id: RULE, number: 30, status: 'DRAFT' });
    service.listRuleVersions.mockImplementation((_id, { cursor }: { cursor: string | null }) =>
      Promise.resolve(pageOf([cursor === null ? draft : summary()])),
    );
    await showRule({ cursor: 'next' });
    expect(screen.queryByRole('link', { name: 'New version' })).toBeNull();
    expect(screen.getByText(/Version 30 is in preparation/)).toBeVisible();
  });

  it('tells a reader who writes no versions nothing about one in preparation', async () => {
    signIn(VIEW);
    service.listRuleVersions.mockResolvedValue(pageOf([summary({ status: 'DRAFT' })]));
    await showRule();
    expect(screen.queryByRole('link', { name: 'New version' })).toBeNull();
    expect(screen.queryByText(/is in preparation/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Dry run' })).toBeVisible();
  });

  it('starts no version while the newest one is unknown', async () => {
    service.listRuleVersions.mockRejectedValue(new BackendApiError(503));
    await showRule();
    expect(screen.queryByRole('link', { name: 'New version' })).toBeNull();
    expect(screen.getByText(/couldn't read the newest version/)).toBeVisible();
  });

  it('is not found for an unknown rule', async () => {
    service.getPostingRule.mockRejectedValue(
      new BackendApiError(404, { code: 'accounting.posting_rule_not_found' }),
    );
    await expect(showRule()).rejects.toThrow('NEXT_NOT_FOUND');
  });
});

describe('rule version pages', () => {
  it('tells an approver what the approval replaces and what is not checked', async () => {
    signIn(CHECKER);
    const pending = { id: VERSION, number: 3, status: 'PENDING_APPROVAL' };
    service.getRuleVersion.mockResolvedValue(version({ ...pending, effectiveFrom: '01-01-2027' }));
    service.listRuleVersions.mockResolvedValue(pageOf([summary({ id: RULE })]));
    await showVersion();
    screen.getByRole('button', { name: 'Approve' }).click();
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/takes over from version 2 on Fri, 1 Jan 2027/)).toBeVisible();
    expect(within(dialog).getByText(/uses account roles: Cash/)).toBeVisible();
  });

  it('offers no approval while the versions it would replace are unknown', async () => {
    signIn(CHECKER);
    service.getRuleVersion.mockResolvedValue(version({ status: 'PENDING_APPROVAL' }));
    service.listRuleVersions.mockRejectedValue(new BackendApiError(503));
    await showVersion();
    expect(screen.getByText(/couldn't read this rule's other versions/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Return to draft' })).toBeVisible();
  });

  it('offers the next version from an approved one, never an edit', async () => {
    await showVersion();
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
    screen.getByRole('button', { name: 'More actions for Version 2' }).click();
    expect(
      await screen.findByRole('menuitem', { name: 'Start the next version from this' }),
    ).toBeVisible();
    await expect(EditPage(ids)).rejects.toThrow('NEXT_REDIRECT');
    await expect(SubmitPage(ids)).rejects.toThrow('NEXT_REDIRECT');
  });

  it('is not found under another rule', async () => {
    service.getRuleVersion.mockResolvedValue(version({ ruleId: VERSION }));
    await expect(VersionPage(ids)).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(EditPage(ids)).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('asks for one sample for each amount, in the currency of the organisation', async () => {
    service.getRuleVersion.mockResolvedValue(version({ status: 'DRAFT' }));
    service.listRuleVersions.mockResolvedValue(pageOf([summary({ id: RULE, number: 1 })]));
    renderWithProviders(<>{await SubmitPage(ids)}</>);
    const paid = screen.getByRole('group', { name: 'PAID' });
    expect(within(paid).getByRole('textbox', { name: /Currency/ })).toHaveValue('KES');
    expect(screen.getByRole('combobox', { name: 'Mapping set' })).toBeVisible();
    expect(screen.getByText(/Edit the draft first/)).toBeVisible();
  });

  it('offers an edit, not a submission, while the legs can never balance', async () => {
    const draft = version({ status: 'DRAFT' });
    service.getRuleVersion.mockResolvedValue({ ...draft, legs: draft.legs.slice(0, 1) });
    renderWithProviders(<>{await SubmitPage(ids)}</>);
    expect(screen.getByText(/There is no credit leg/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Edit the draft' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Submit for approval' })).toBeNull();
  });

  it('copies the legs of a version of the same rule only', async () => {
    const props = { params: Promise.resolve({ ruleId: RULE }), ...query({ from: VERSION }) };
    const { unmount } = renderWithProviders(<>{await NewVersionPage(props)}</>);
    expect(screen.getByText(/legs are copied from version/)).toBeVisible();
    expect(screen.getByLabelText(/First day in force/)).toHaveValue('');
    unmount();
    service.getRuleVersion.mockResolvedValue(version({ ruleId: VERSION }));
    renderWithProviders(<>{await NewVersionPage(props)}</>);
    expect(screen.getByText(/couldn't read the version to copy/)).toBeVisible();
  });
});

describe('preview and dry run', () => {
  it('previews any version for a reader, and not one whose legs can never balance', async () => {
    signIn(VIEW);
    const { unmount } = renderWithProviders(<>{await PreviewPage(ids)}</>);
    expect(screen.getByRole('group', { name: 'PAID' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Mapping set' })).toBeVisible();
    // A reader without a view of the chart never asks for the accounts.
    expect(service.ruleAccounts).not.toHaveBeenCalled();
    unmount();
    service.getRuleVersion.mockResolvedValue({ ...version(), legs: version().legs.slice(0, 1) });
    renderWithProviders(<>{await PreviewPage(ids)}</>);
    expect(screen.getByText(/There is no credit leg/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Preview' })).toBeNull();
  });

  it('starts a dry run from the rule and its version in force, on the business date', async () => {
    const { unmount } = renderWithProviders(<>{await DryRunPage(query({ rule: RULE }))}</>);
    expect(screen.getByRole('textbox', { name: /Event code/ })).toHaveValue('SAVINGS_DEPOSIT');
    expect(screen.getByLabelText(/Posting date/)).toHaveValue('2026-09-07');
    expect(screen.getByRole('textbox', { name: /Amount code/ })).toHaveValue('PAID');
    unmount();
    renderWithProviders(<>{await DryRunPage(query({ rule: 'nonsense' }))}</>);
    expect(screen.getByRole('textbox', { name: /Event code/ })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: /Currency/ })).toHaveValue('KES');
  });

  it('refuses both without the permission', async () => {
    signIn(['gl_account.view']);
    const { unmount } = renderWithProviders(<>{await PreviewPage(ids)}</>);
    expect(screen.getByText(/don't have permission/i)).toBeVisible();
    unmount();
    renderWithProviders(<>{await DryRunPage(query())}</>);
    expect(screen.getByText(/don't have permission/i)).toBeVisible();
  });
});
