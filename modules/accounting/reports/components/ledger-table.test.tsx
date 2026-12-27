import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { LedgerMovement, LedgerPage } from '../report-contract';
import { LedgerTable } from './ledger-table';

const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';
const JOURNAL_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b99';

function movement(overrides: Partial<LedgerMovement> = {}): LedgerMovement {
  return {
    lineId: '22222222-2222-4222-8222-222222222222',
    journalEntryId: JOURNAL_ID,
    entryNumber: '1008',
    entryType: 'MANUAL',
    postingDate: '07-09-2026',
    branchId: null,
    debit: '108.00',
    credit: '0',
    narrative: 'Opening deposit',
    sourceModule: 'MANUAL',
    subledgerReference: null,
    runningBalanceSigned: '108.00',
    accountCurrencyDebit: '108.00',
    accountCurrencyCredit: '0',
    accountCurrencyRunningBalanceSigned: '108.00',
    ...overrides,
  };
}

function ledgerPage(overrides: Partial<LedgerPage> = {}): LedgerPage {
  return {
    accountId: ACCOUNT_ID,
    accountCode: '1000-1.2',
    accountName: 'Cash on hand',
    branchId: null,
    fromDate: '01-01-2026',
    toDate: '07-09-2026',
    functionalCurrencyCode: 'KES',
    accountCurrencyCode: 'KES',
    openingSigned: '0.00',
    accountCurrencyOpeningSigned: '0.00',
    movements: [movement()],
    closingSigned: '108.00',
    accountCurrencyClosingSigned: '108.00',
    nextCursor: null,
    ...overrides,
  };
}

interface TableOptions {
  page?: LedgerPage;
  firstPage?: boolean;
  linkEntries?: boolean;
  branchNames?: ReadonlyMap<string, string>;
}

function renderTable({
  page = ledgerPage(),
  firstPage = true,
  linkEntries = true,
  branchNames = new Map(),
}: TableOptions = {}) {
  renderWithProviders(
    <LedgerTable
      page={page}
      firstPage={firstPage}
      accountLabel="1000-1.2 Cash on hand"
      branchNames={branchNames}
      linkEntries={linkEntries}
    />,
  );
  return screen.getByRole('table', { name: 'Ledger of 1000-1.2 Cash on hand' });
}

/** The text of each direct cell of a row, in column order (the date is a row header). */
function cellTexts(row: HTMLElement): (string | null)[] {
  return Array.from(row.children).map((cell) => cell.textContent);
}

describe('LedgerTable', () => {
  it('page 1 starts with Opening balance and ends with Carried forward when more pages exist', () => {
    const table = renderTable({ page: ledgerPage({ nextCursor: 'v1.aaa.bbb' }) });

    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Opening balance');
    expect(rows[rows.length - 1]).toHaveTextContent('Carried forward');
    expect(screen.queryByText('Closing balance')).toBeNull();
  });

  it('a later page starts with Brought forward and the last ends with Closing balance', () => {
    const table = renderTable({ firstPage: false });

    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Brought forward');
    expect(rows[rows.length - 1]).toHaveTextContent('Closing balance');
    expect(screen.queryByText('Opening balance')).toBeNull();
  });

  it('links entry 1008 to its journal when linkEntries, text otherwise', () => {
    renderTable({ linkEntries: true });
    expect(screen.getByRole('link', { name: '1008' })).toHaveAttribute(
      'href',
      `/accounting/journals/${JOURNAL_ID}`,
    );
  });

  it('shows the entry number as text when the reader may not open journals', () => {
    renderTable({ linkEntries: false });
    expect(screen.queryByRole('link', { name: '1008' })).toBeNull();
    expect(screen.getByText('1008')).toBeInTheDocument();
  });

  it('running balance reads KES 108.00 Dr', () => {
    const table = renderTable();
    const row = within(table).getByRole('row', { name: /1008/ });
    expect(within(row).getByText(/108\.00 Dr/)).toBeInTheDocument();
  });

  it('a credit row leaves Debit blank', () => {
    const table = renderTable({
      page: ledgerPage({
        movements: [
          movement({
            entryNumber: '1009',
            debit: '0',
            credit: '500.00',
            runningBalanceSigned: '-500.00',
            accountCurrencyDebit: '0',
            accountCurrencyCredit: '500.00',
            accountCurrencyRunningBalanceSigned: '-500.00',
          }),
        ],
        closingSigned: '-500.00',
        accountCurrencyClosingSigned: '-500.00',
      }),
    });

    const headers = within(table)
      .getAllByRole('columnheader')
      .map((header) => header.textContent);
    const row = within(table).getByRole('row', { name: /1009/ });
    const cells = cellTexts(row);
    expect(cells[headers.indexOf('Debit')]).toBe('');
    expect(cells[headers.indexOf('Credit')]).toMatch(/500\.00/);
    expect(cells[headers.indexOf('Balance')]).toMatch(/500\.00 Cr/);
  });

  it('a USD account adds USD debit, USD credit, USD balance columns', () => {
    renderTable({
      page: ledgerPage({
        accountCurrencyCode: 'USD',
        accountCurrencyOpeningSigned: '0.00',
        movements: [
          movement({
            accountCurrencyDebit: '1000.00',
            accountCurrencyCredit: '0',
            accountCurrencyRunningBalanceSigned: '1000.00',
          }),
        ],
        accountCurrencyClosingSigned: '1000.00',
      }),
    });

    for (const name of [
      'KES debit',
      'KES credit',
      'KES balance',
      'USD debit',
      'USD credit',
      'USD balance',
    ]) {
      expect(screen.getByRole('columnheader', { name })).toBeInTheDocument();
    }
    const table = screen.getByRole('table', { name: 'Ledger of 1000-1.2 Cash on hand' });
    const row = within(table).getByRole('row', { name: /1008/ });
    expect(within(row).getByText(/1,000\.00 Dr/)).toBeInTheDocument();
  });

  it('an empty first page keeps the opening row and says nothing was posted', () => {
    const table = renderTable({
      page: ledgerPage({
        movements: [],
        closingSigned: '0.00',
        accountCurrencyClosingSigned: '0.00',
      }),
    });

    expect(within(table).getByRole('row', { name: /Opening balance/ })).toBeInTheDocument();
    expect(
      screen.getByText('Nothing was posted to this account in this window.'),
    ).toBeInTheDocument();
  });
});
