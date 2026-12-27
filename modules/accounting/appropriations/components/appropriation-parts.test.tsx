import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { appropriation, CHECKER, DIVIDENDS, MAKER } from '../appropriation-fixtures';
import { AppropriationFacts } from './appropriation-facts';
import { AppropriationLinesTable } from './appropriation-lines-table';
import { AppropriationsTable } from './appropriations-table';

const people = new Map([
  [MAKER, 'Ama Accountant'],
  [CHECKER, 'Kofi Approver'],
]);

describe('appropriation parts', () => {
  it('lists each with its year, surplus, status and maker', () => {
    renderWithProviders(
      <AppropriationsTable appropriations={[appropriation({ lines: null })]} people={people} />,
    );
    const row = screen.getAllByRole('row')[1];
    if (row === undefined) throw new Error('no row');
    expect(within(row).getByRole('link', { name: '31 Dec 2025' })).toHaveAttribute(
      'href',
      `/accounting/appropriations/${appropriation().id}`,
    );
    expect(row.textContent.replaceAll('\u00a0', ' ')).toContain('KES 5,000.00');
    expect(row).toHaveTextContent('Draft');
    expect(row).toHaveTextContent('Ama Accountant');
  });

  it('shows the lines, their total, and an account it cannot name by a short id', () => {
    renderWithProviders(
      <AppropriationLinesTable
        lines={[
          ...(appropriation().lines ?? []),
          {
            lineNumber: 3,
            kind: 'DIVIDEND',
            accountId: DIVIDENDS,
            accountCode: null,
            accountName: null,
            amount: '250.00',
          },
        ]}
        currency="KES"
      />,
    );
    const table = screen.getByRole('table');
    const text = table.textContent.replaceAll('\u00a0', ' ');
    expect(text).toContain('3100 · Statutory reserve');
    expect(text).toContain('Other reserve');
    expect(text).toContain("Members' dividend");
    expect(text).toMatch(/Account 0c0000/);
    expect(text).toContain('KES 1,750.00');
  });

  it('names the approver of a posted one, and the percentage it was judged by', () => {
    renderWithProviders(
      <AppropriationFacts
        appropriation={appropriation({
          status: 'POSTED',
          submittedBy: MAKER,
          submittedAt: '2026-03-30T08:00:00Z',
          decidedBy: CHECKER,
          decidedAt: '2026-03-31T09:00:00Z',
          minimumPercent: '20.0000',
          limits: null,
        })}
        people={people}
        timeZone="UTC"
      />,
    );
    expect(screen.getByText('Approved by')).toBeVisible();
    expect(screen.getByText(/Kofi Approver, 31 Mar 2026/)).toBeVisible();
    expect(screen.getByText('20% of the surplus')).toBeVisible();
    expect(screen.getByText('From the ledger')).toBeVisible();
  });

  it('names the rejecter of a draft that came back, and what it is measured against now', () => {
    renderWithProviders(
      <AppropriationFacts
        appropriation={appropriation({ decidedBy: CHECKER, decidedAt: '2026-03-31T09:00:00Z' })}
        people={people}
        timeZone="UTC"
      />,
    );
    expect(screen.getByText('Rejected by')).toBeVisible();
    expect(screen.getByText('KES 1,000.00 (20% of the surplus)')).toBeVisible();
    expect(screen.getByText('KES 9,000.00')).toBeVisible();
  });

  it('does not call the rejecter an approver once it is submitted again', () => {
    renderWithProviders(
      <AppropriationFacts
        appropriation={appropriation({
          status: 'PENDING_APPROVAL',
          submittedBy: MAKER,
          submittedAt: '2026-04-01T08:00:00Z',
          decidedBy: CHECKER,
          decidedAt: '2026-03-31T09:00:00Z',
        })}
        people={people}
        timeZone="UTC"
      />,
    );
    expect(screen.getByText('Last rejected by')).toBeVisible();
    expect(screen.queryByText('Approved by')).not.toBeInTheDocument();
  });
});
