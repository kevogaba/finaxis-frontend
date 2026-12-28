import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { FiscalPeriod } from '../fiscal-contract';
import { FiscalPeriodsTable } from './fiscal-periods-table';

const PERIODS: FiscalPeriod[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    fiscalYearId: '99999999-9999-4999-8999-999999999999',
    number: 1,
    name: 'January',
    startDate: '01-01-2026',
    endDate: '31-01-2026',
    status: 'CLOSED',
    closedBy: null,
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    fiscalYearId: '99999999-9999-4999-8999-999999999999',
    number: 2,
    name: 'February',
    startDate: '01-02-2026',
    endDate: '28-02-2026',
    status: 'ARCHIVED',
    closedBy: null,
  },
];

describe('FiscalPeriodsTable', () => {
  it('links each period to /accounting/fiscal/periods/{id}', () => {
    renderWithProviders(<FiscalPeriodsTable periods={PERIODS} />);
    const table = screen.getByRole('table', { name: 'Periods' });
    expect(within(table).getByRole('link', { name: /January/ })).toHaveAttribute(
      'href',
      '/accounting/fiscal/periods/11111111-1111-4111-8111-111111111111',
    );
    expect(within(table).getByRole('link', { name: /February/ })).toHaveAttribute(
      'href',
      '/accounting/fiscal/periods/22222222-2222-4222-8222-222222222222',
    );
  });

  it('shows Unknown (ARCHIVED) for an unknown status', () => {
    renderWithProviders(<FiscalPeriodsTable periods={PERIODS} />);
    expect(screen.getByText('Unknown (ARCHIVED)')).toBeInTheDocument();
    expect(screen.getByText('Closed')).toBeInTheDocument();
  });
});
