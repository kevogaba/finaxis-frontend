import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';

const getCurrentContextProfile = vi.fn();
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));

const { default: AccountingPage } = await import('./page');

const PREPARER_APPROVER = [
  'journal.create_manual',
  'journal.submit',
  'journal.approve',
  'journal.view',
];

function resolved(codes: string[]) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: { permissions: codes, permission_scopes: permissionScopes(codes) },
    context: { module: { id: 'administration', name: 'Administration' } },
  });
}

async function show() {
  return renderWithProviders(<>{await AccountingPage()}</>);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('AccountingPage', () => {
  it('has exactly one h1, Accounting', async () => {
    resolved(PREPARER_APPROVER);
    await show();
    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Accounting');
  });

  it("lists a preparer+approver's capabilities in the 'What you can do' card", async () => {
    resolved(PREPARER_APPROVER);
    await show();
    const card = screen.getByRole('region', { name: 'What you can do' });
    expect(within(card).getByText('Prepare manual journals')).toBeInTheDocument();
    expect(within(card).getByText('Approve journals')).toBeInTheDocument();
    expect(within(card).getByText('Read posted journals')).toBeInTheDocument();
    expect(within(card).getAllByText('organisation-wide')).toHaveLength(3);
    expect(screen.queryByText(/No capabilities/)).toBeNull();
  });

  it('says so when the holder has accounting access but no listed capability', async () => {
    resolved(['fiscal_period.view']);
    await show();
    expect(
      screen.getByText('No capabilities are listed for your role in this context yet.'),
    ).toBeInTheDocument();
  });
});
