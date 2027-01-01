import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import { loanFixture, loanStatementFixture } from '../loan-fixtures';
import { besideTheLoan } from '../loan-rules';

const readWholeLoanStatement = vi.fn();
vi.mock('../statement-actions', () => ({
  readWholeLoanStatement: (...args: unknown[]) => readWholeLoanStatement(...args) as unknown,
}));

const { PrintClearance, PrintLoanStatement } = await import('./loan-papers');

const print = vi.fn();
const heading = {
  organisationName: 'Greenfield SACCO',
  branchName: 'Head Office',
  loanNumber: 'L-000001',
  productName: 'Normal loan',
  memberNumber: 'GF-000001',
};
const paperText = () =>
  (document.querySelector('[data-print-sheet]')?.textContent ?? '').replace(/\u00a0/g, ' ');

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('print', print);
});

describe('the papers of a loan', () => {
  it('print the whole statement, and beneath it what is owed beside the loan', async () => {
    readWholeLoanStatement.mockResolvedValue({ kind: 'ready', statement: loanStatementFixture() });
    let paper = '';
    print.mockImplementation(() => {
      paper = paperText();
    });
    renderWithProviders(
      <PrintLoanStatement
        {...{ loanId: 'loan', from: '2026-04-01', to: '2026-04-30', heading }}
        beside={besideTheLoan(loanFixture())}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Print' }));
    await waitFor(() => {
      expect(print).toHaveBeenCalledOnce();
    });
    expect(readWholeLoanStatement).toHaveBeenCalledWith('loan', '2026-04-01', '2026-04-30');
    for (const text of ['GF-000001', 'KES 4,616.25', 'Owed at the end', 'KES 60.83']) {
      expect(paper).toContain(text);
    }
  });

  it('say until when the amount that clears it is good', async () => {
    let paper = '';
    print.mockImplementation(() => {
      paper = paperText();
    });
    renderWithProviders(
      <PrintClearance
        heading={{ ...heading, memberNumber: null }}
        clearance={{
          on: '07-09-2026',
          currencyCode: 'KES',
          owed: loanFixture().owed,
          charges: [],
          total: '92579.39',
        }}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Print' }));
    await waitFor(() => {
      expect(print).toHaveBeenCalledOnce();
    });
    expect(paper).toContain('Good for payment on');
    expect(paper).toContain('In allKES 92,579.39');
    // A reader who can't open the member has no number to print.
    expect(paper).not.toContain('Member number');
  });
});
