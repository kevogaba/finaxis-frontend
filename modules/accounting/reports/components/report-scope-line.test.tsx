import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { formatBusinessDate } from '@/lib/format';
import { renderWithProviders } from '@/test/test-utils';
import { ReportScopeLine } from './report-scope-line';

const FROM = formatBusinessDate('01-01-2026', 'short');
const TO = formatBusinessDate('07-09-2026', 'short');

describe('ReportScopeLine', () => {
  it('names a window, its dates and the branch label', () => {
    renderWithProviders(
      <ReportScopeLine
        fromDate="01-01-2026"
        toDate="07-09-2026"
        periodName={null}
        branchLabel="All branches"
      />,
    );

    expect(screen.getByText(`${FROM} to ${TO} · All branches`)).toBeInTheDocument();
  });

  it('names a fiscal period before its dates', () => {
    renderWithProviders(
      <ReportScopeLine
        fromDate="01-08-2026"
        toDate="31-08-2026"
        periodName="August 2026"
        branchLabel="Head Office"
      />,
    );

    expect(
      screen.getByText(
        `Fiscal period August 2026 · ${formatBusinessDate('01-08-2026', 'short')} to ${formatBusinessDate('31-08-2026', 'short')} · Head Office`,
      ),
    ).toBeInTheDocument();
  });
});
