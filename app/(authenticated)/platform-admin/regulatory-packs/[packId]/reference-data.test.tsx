import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import type { TemplateAccount } from '@/modules/accounting/chart-templates/template-contract';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';

const mocks = vi.hoisted(() => ({
  getCurrentContextProfile: vi.fn(),
  getRegulatoryPack: vi.fn(),
  listPackVersions: vi.fn(),
  listPackTemplates: vi.fn(),
  getPackTemplate: vi.fn(),
  listPackTemplateAccounts: vi.fn(),
  listPackReportingLines: vi.fn(),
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
vi.mock('@/modules/platform-administration/regulatory/pack-service', () => ({
  getRegulatoryPack: mocks.getRegulatoryPack,
  listPackVersions: mocks.listPackVersions,
}));
vi.mock('@/modules/platform-administration/regulatory/reference-data-service', () => ({
  listPackTemplates: mocks.listPackTemplates,
  getPackTemplate: mocks.getPackTemplate,
  listPackTemplateAccounts: mocks.listPackTemplateAccounts,
  listPackReportingLines: mocks.listPackReportingLines,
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
  usePathname: () => '/platform-admin/regulatory-packs',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const { default: PackLayout } = await import('./(record)/layout');
const { default: TemplatesPage } = await import('./(record)/templates/page');
const { default: LinesPage } = await import('./(record)/statement-lines/page');
const { default: TemplatePage } = await import('./templates/[templateId]/page');

const PACK = '18000000-0000-4000-8000-000000000001';
const OTHER_PACK = '18000000-0000-4000-8000-000000000002';
const TEMPLATE = 'c7000000-0000-4000-8000-000000000001';
const BASE = `/platform-admin/regulatory-packs/${PACK}`;

const template = {
  id: TEMPLATE,
  packId: PACK,
  code: 'SACCO-GENERIC',
  versionNumber: 1,
  name: 'Generic SACCO chart',
  status: 'ACTIVE',
  effectiveFrom: '01-01-2026',
};
const account: TemplateAccount = {
  code: '1110',
  parentCode: '1100',
  accountClass: 'ASSET',
  usage: 'POSTABLE',
  isContraAccount: false,
  manualPostingAllowed: true,
  controlSubledgerKind: null,
  designation: null,
  balanceWatch: null,
  names: { en: 'Cash in tills', sw: 'Fedha kaunta' },
  lines: [],
};
const page = <T,>(items: T[], totalItems = items.length, number = 0) => ({
  items,
  page: {
    number,
    size: 20,
    totalItems,
    totalPages: Math.ceil(totalItems / 20),
    hasNext: false,
    hasPrevious: number > 0,
  },
});
const refuse = (status: number, code: string) => new BackendApiError(status, { code });

function signIn(codes: readonly string[] = ['regulatory_pack.view']) {
  mocks.getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    context: { organization: { id: 'platform' } },
    profile: { user_id: 'me', permissions: codes, permission_scopes: permissionScopes([...codes]) },
  });
}
const args = (search: Record<string, string> = {}, packId = PACK) => ({
  params: Promise.resolve({ packId }),
  searchParams: Promise.resolve(search),
});
const show = async (element: Promise<React.ReactNode>) => renderWithProviders(<>{await element}</>);

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
  mocks.getRegulatoryPack.mockResolvedValue({
    id: PACK,
    packCode: 'TZ-TCDC-TIER3A',
    marketCode: 'TZ',
    regulator: 'TCDC',
    licenceClass: 'TIER3A',
    name: 'Tanzania Tier 3',
    status: 'ACTIVE',
  });
  mocks.listPackVersions.mockResolvedValue(page([]));
  mocks.listPackTemplates.mockResolvedValue(page([template]));
  mocks.getPackTemplate.mockResolvedValue(template);
  mocks.listPackTemplateAccounts.mockResolvedValue(page([account]));
  mocks.listPackReportingLines.mockResolvedValue(
    page([
      {
        id: TEMPLATE,
        scheme: 'CASH_FLOW',
        statementCode: 'CASH_FLOW',
        section: 'OPERATING',
        lineCode: 'CF_LOANS',
        labels: { en: 'Change in loans', sw: 'Badiliko la mikopo' },
        effectiveFrom: '01-01-2026',
        effectiveTo: null,
      },
    ]),
  );
});

describe('the pack record', () => {
  const layout = (packId = PACK) =>
    PackLayout({ children: <p>Tab</p>, params: Promise.resolve({ packId }) });

  it('has a tab for the versions, the templates and the lines', async () => {
    await show(layout());
    expect(
      screen.getAllByRole('tab').map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Versions', BASE],
      ['Chart templates', `${BASE}/templates`],
      ['Reporting lines', `${BASE}/statement-lines`],
    ]);
  });

  it('shows no tab, and reads nothing, without the view', async () => {
    signIn([]);
    await show(layout());
    expect(screen.queryByText('Tab')).toBeNull();
    expect(mocks.getRegulatoryPack).not.toHaveBeenCalled();
  });

  it('shows the problem in place of the tabs when the pack cannot be read', async () => {
    mocks.getRegulatoryPack.mockRejectedValue(refuse(404, 'regulatory.pack_not_found'));
    await show(layout());
    expect(screen.queryByText('Tab')).toBeNull();
  });

  it('refuses a malformed id before any read', async () => {
    await expect(layout('nope')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(mocks.getRegulatoryPack).not.toHaveBeenCalled();
  });
});

describe('the templates tab', () => {
  it("lists the pack's templates with their status, each linking to its record", async () => {
    await show(TemplatesPage(args({ status: 'ACTIVE' })));
    expect(mocks.listPackTemplates).toHaveBeenCalledWith(PACK, {
      status: 'ACTIVE',
      page: 0,
      size: 10,
    });
    const table = screen.getByRole('table', { name: 'Chart templates' });
    expect(within(table).getByRole('link', { name: 'Generic SACCO chart' })).toHaveAttribute(
      'href',
      `${BASE}/templates/${TEMPLATE}`,
    );
    expect(within(table).getByText('Active')).toBeVisible();
  });

  it('says when the pack has none, and when none has the status', async () => {
    mocks.listPackTemplates.mockResolvedValue(page([]));
    const { unmount } = await show(TemplatesPage(args()));
    expect(screen.getByText('No chart templates')).toBeVisible();
    unmount();
    await show(TemplatesPage(args({ status: 'RETIRED' })));
    expect(screen.getByText('No templates with this status')).toBeVisible();
  });

  it('reads nothing without the view', async () => {
    signIn([]);
    await show(TemplatesPage(args()));
    expect(mocks.listPackTemplates).not.toHaveBeenCalled();
  });

  it('sends a page past the end to the last page', async () => {
    mocks.listPackTemplates.mockResolvedValue(page([], 1, 3));
    await expect(TemplatesPage(args({ page: '3' }))).rejects.toThrow(
      `NEXT_REDIRECT ${BASE}/templates`,
    );
  });
});

describe('the reporting lines tab', () => {
  it('shows each line with its statement, section and every language', async () => {
    await show(LinesPage(args()));
    const table = screen.getByRole('table', { name: 'Reporting lines' });
    for (const text of [
      'CF_LOANS',
      'Change in loans',
      'Badiliko la mikopo',
      'Cash flow statement',
      'Operating activities',
    ]) {
      expect(within(table).getByText(text)).toBeVisible();
    }
    expect(within(table).getByRole('columnheader', { name: 'Name (Swahili)' })).toBeVisible();
    expect(screen.getByText(/in force today, unless you choose another date/)).toBeVisible();
  });

  it('says when no line was in force', async () => {
    mocks.listPackReportingLines.mockResolvedValue(page([]));
    await show(LinesPage(args({ as_of: '2020-01-01' })));
    expect(mocks.listPackReportingLines).toHaveBeenCalledWith(
      PACK,
      expect.objectContaining({ asOf: '2020-01-01' }),
    );
    expect(screen.getByText('No reporting lines')).toBeVisible();
  });
});

describe('the template record', () => {
  const open = (templateId = TEMPLATE, packId = PACK) =>
    TemplatePage({
      params: Promise.resolve({ packId, templateId }),
      searchParams: Promise.resolve({}),
    });

  it('names every account in every language', async () => {
    await show(open());
    expect(screen.getByRole('heading', { level: 1, name: 'Generic SACCO chart' })).toBeVisible();
    const table = screen.getByRole('table', { name: 'Accounts in this template' });
    expect(within(table).getByText('Cash in tills')).toBeVisible();
    expect(within(table).getByText('Fedha kaunta')).toBeVisible();
    expect(within(table).getByRole('columnheader', { name: 'Name (English)' })).toBeVisible();
  });

  it("is not found for a malformed id, an unknown template or another pack's", async () => {
    await expect(open('nope')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(mocks.getPackTemplate).not.toHaveBeenCalled();
    await expect(open(TEMPLATE, OTHER_PACK)).rejects.toThrow('NEXT_NOT_FOUND');
    mocks.getPackTemplate.mockRejectedValue(refuse(404, 'accounting.chart_template_not_found'));
    await expect(open()).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('keeps the facts when the accounts cannot be read', async () => {
    mocks.listPackTemplateAccounts.mockRejectedValue(refuse(500, 'internal_error'));
    await show(open());
    expect(screen.getByText('SACCO-GENERIC')).toBeVisible();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
