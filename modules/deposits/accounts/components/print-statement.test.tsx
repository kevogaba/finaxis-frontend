import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import { statementFixture } from '../deposit-account-fixtures';

const readWholeStatement = vi.fn();
vi.mock('../statement-actions', () => ({
  readWholeStatement: (...args: unknown[]) => readWholeStatement(...args) as unknown,
}));

const { PrintStatement } = await import('./print-statement');

const print = vi.fn();
const show = () =>
  renderWithProviders(
    <PrintStatement
      family="savings"
      accountId="account"
      from="2026-02-01"
      to="2026-02-28"
      heading={{
        organisationName: 'Greenfield SACCO',
        branchName: 'Head Office',
        accountNumber: 'S-GF-000001-ORDINARY',
        productName: 'Everyday savings',
        memberNumber: 'GF-000001',
      }}
    />,
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('print', print);
});

describe('PrintStatement', () => {
  it('puts the whole statement on the paper before it prints', async () => {
    readWholeStatement.mockResolvedValue({ kind: 'ready', statement: statementFixture() });
    let paper = '';
    print.mockImplementation(() => {
      paper = document.querySelector('[data-print-statement]')?.textContent ?? '';
    });
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Print' }));
    await waitFor(() => {
      expect(print).toHaveBeenCalledOnce();
    });
    expect(paper).toContain('GF-000001');
    expect(paper).toContain('Balance at the end');
    expect(paper.replace(/\u00a0/g, ' ')).toContain('KES 10,500.00');
  });

  it.each([
    ['too-long', /more than 1,000 movements/],
    ['unavailable', /nothing was printed/],
  ])('says why it did not print (%s)', async (kind, text) => {
    readWholeStatement.mockResolvedValue({ kind });
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(print).not.toHaveBeenCalled();
  });

  it('says so when the request itself fails', async () => {
    readWholeStatement.mockRejectedValue(new Error('offline'));
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(await screen.findByText(/nothing was printed/)).toBeInTheDocument();
  });
});
