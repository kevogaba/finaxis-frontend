import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { FiscalYear } from '../fiscal-contract';
import { FiscalYearsTable } from './fiscal-years-table';

const YEARS: FiscalYear[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    code: 'FY2026',
    name: 'Financial year 2026',
    startDate: '01-01-2026',
    endDate: '07-09-2026',
    status: {
      periodCount: 4,
      coveredDays: 250,
      yearDays: 250,
      fullyDivided: true,
      closed: false,
      locked: false,
      periodsByStatus: { FUTURE: 0, OPEN: 4, CLOSED: 0, LOCKED: 0 },
    },
  },
];

describe('FiscalYearsTable', () => {
  it('renders a row per year with a link to its record and dd MMM yyyy dates', () => {
    renderWithProviders(<FiscalYearsTable years={YEARS} />);
    const table = screen.getByRole('table', { name: 'Fiscal years' });
    expect(within(table).getByRole('link', { name: 'FY2026' })).toHaveAttribute(
      'href',
      '/accounting/fiscal/11111111-1111-4111-8111-111111111111',
    );
    expect(within(table).getByText('Financial year 2026')).toBeInTheDocument();
    expect(within(table).getByText(/1 Jan 2026/)).toBeInTheDocument();
    expect(within(table).getByText(/7 Sep 2026/)).toBeInTheDocument();
    expect(within(table).getByText('4')).toBeInTheDocument();
    expect(within(table).getByText('In progress')).toBeInTheDocument();
  });
});
