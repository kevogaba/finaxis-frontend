import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { FiscalYear } from '../fiscal-contract';
import { FiscalYearStatusChip } from './fiscal-year-status-chip';

type YearStatus = FiscalYear['status'];

function status(overrides: Partial<YearStatus>): YearStatus {
  return {
    periodCount: 0,
    coveredDays: 0,
    yearDays: 365,
    fullyDivided: true,
    closed: false,
    locked: false,
    periodsByStatus: { FUTURE: 0, OPEN: 0, CLOSED: 0, LOCKED: 0 },
    ...overrides,
  };
}

describe('FiscalYearStatusChip', () => {
  it('reads Locked when every period of the year is locked', () => {
    renderWithProviders(<FiscalYearStatusChip status={status({ locked: true, closed: true })} />);
    expect(screen.getByText('Locked')).toBeInTheDocument();
  });

  it('reads Closed when the year is closed but not locked', () => {
    renderWithProviders(<FiscalYearStatusChip status={status({ closed: true })} />);
    expect(screen.getByText('Closed')).toBeInTheDocument();
  });

  it('reads Not fully divided when the year has days without a period', () => {
    renderWithProviders(
      <FiscalYearStatusChip status={status({ fullyDivided: false, coveredDays: 100 })} />,
    );
    expect(screen.getByText('Not fully divided')).toBeInTheDocument();
  });

  it('reads In progress when the year is fully divided and still open', () => {
    renderWithProviders(<FiscalYearStatusChip status={status({ fullyDivided: true })} />);
    expect(screen.getByText('In progress')).toBeInTheDocument();
  });
});
