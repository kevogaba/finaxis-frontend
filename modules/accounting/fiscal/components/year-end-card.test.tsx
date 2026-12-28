import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { closePreviewSchema } from '../fiscal-contract';
import { YearEndClosed, YearEndPreview } from './year-end-card';

const BRANCH = '0196c8a2-7d2f-7b1e-8a55-000000000001';
const UNKNOWN = '0196c8a2-7d2f-7b1e-8a55-0000000000ff';

const scope = (
  branchId: string | null,
  accounts: number,
  net: string,
  side: 'CREDIT' | 'DEBIT' | null,
) => ({
  branch_id: branchId,
  accounts_cleared: accounts,
  net_earnings: net,
  retained_earnings_side: side,
});

function show(scopes: ReturnType<typeof scope>[], designated = true, canViewChart = true) {
  renderWithProviders(
    <YearEndPreview
      preview={closePreviewSchema.parse({
        fiscal_year_id: '11111111-1111-4111-8111-111111111111',
        as_of: '31-12-2026',
        functional_currency_code: 'KES',
        retained_earnings_designated: designated,
        scopes,
      })}
      branchNames={new Map([[BRANCH, 'Westlands']])}
      canViewChart={canViewChart}
    />,
  );
}

const rowText = (name: string) =>
  within(screen.getByRole('table'))
    .getByRole('rowheader', { name })
    .closest('tr')
    ?.textContent.replaceAll('\u00a0', ' ');

describe('YearEndPreview', () => {
  it('says profit, loss and zero in words, with the retained earnings side', () => {
    show([
      scope(null, 14, '182000.000000', 'CREDIT'),
      scope(BRANCH, 3, '-1200.500000', 'DEBIT'),
      scope(UNKNOWN, 2, '0.000000', null),
    ]);
    expect(rowText('No branch (institution level)')).toContain('14Profit KES 182,000.00Credit');
    expect(rowText('Westlands')).toContain('3Loss KES 1,200.50Debit');
    expect(rowText('Branch 0196c8a2')).toContain('2KES 0.00No entry');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('warns when no retained earnings account is designated, with a link only for a chart reader', () => {
    show([], false);
    expect(screen.getByRole('alert')).toHaveTextContent("can't be closed yet");
    expect(screen.getByRole('link', { name: 'Open the chart of accounts' })).toHaveAttribute(
      'href',
      '/accounting/accounts',
    );
    expect(screen.getByText('There are no income or expense balances to close.')).toBeVisible();
  });

  it('shows no chart link without the chart permission', () => {
    show([], false, false);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('warns past the 2,000 accounts the platform closes in one branch', () => {
    show([scope(null, 2000, '1.000000', 'CREDIT')]);
    expect(screen.queryByRole('alert')).toBeNull();
    show([scope(null, 2001, '1.000000', 'CREDIT')]);
    expect(screen.getByRole('alert')).toHaveTextContent('at most 2,000 accounts');
  });
});

describe('YearEndClosed', () => {
  it('links to its closing journals and the trial balance before closing, each by permission', () => {
    renderWithProviders(<YearEndClosed endDate="31-12-2026" canReadJournals canReadReports />);
    expect(screen.getByRole('link', { name: 'Closing journals' })).toHaveAttribute(
      'href',
      '/accounting/journals?from=2026-12-31&to=2026-12-31&entry_type=CLOSING',
    );
    expect(screen.getByRole('link', { name: 'Trial balance before closing' })).toHaveAttribute(
      'href',
      '/accounting/reports/trial-balance?from=2026-12-31&to=2026-12-31&exclude_closing_journals=true',
    );
  });

  it('shows no links without the permissions', () => {
    renderWithProviders(
      <YearEndClosed endDate="31-12-2026" canReadJournals={false} canReadReports={false} />,
    );
    expect(screen.queryByRole('link')).toBeNull();
  });
});
