import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { BATCH_ID, CASH, EQUITY, openingLine } from '../opening-fixtures';
import type { OpeningLine } from '../opening-contract';
import { OpeningLinesEditor } from './opening-lines-editor';

const { replaceOpeningLinesAction } = vi.hoisted(() => ({
  replaceOpeningLinesAction:
    vi.fn<(id: string, previous: unknown, formData: FormData) => Promise<unknown>>(),
}));
vi.mock('../opening-actions', () => ({ replaceOpeningLinesAction }));

const option = (id: string, code: string, controlKind: string | null = null) => ({
  id,
  code,
  name: `Account ${code}`,
  currencyCode: 'KES',
  controlKind,
  available: true,
});

function show(lines: OpeningLine[], controlKind: string | null = null) {
  renderWithProviders(
    <OpeningLinesEditor
      batchId={BATCH_ID}
      rowVersion={3}
      functionalCurrency="KES"
      initialLines={lines}
      accounts={[option(CASH, '1000'), option(EQUITY, '3000', controlKind)]}
      accountsTruncated={false}
      branches={[]}
    />,
  );
}
const amount = (line: number) => screen.getByLabelText(`Amount in KES, line ${String(line)}`);
const save = () => {
  fireEvent.click(screen.getByText('Save lines'));
};
const rows = () => document.querySelectorAll('table[aria-label="Edit opening balance lines"] tr');
const sent = (call = 0) =>
  JSON.parse(replaceOpeningLinesAction.mock.calls[call]?.[2].get('lines') as string) as {
    amount: string;
  }[];
const TWO = [
  openingLine(),
  openingLine({ lineNumber: 2, accountId: EQUITY, side: 'CREDIT', amount: '100.00' }),
];
const REFUSED = {
  ok: false,
  formError: 'Some lines were not accepted, so nothing was saved.',
  fieldErrors: {},
  code: 'accounting.opening_lines_invalid',
  requestId: null,
};

describe('OpeningLinesEditor', () => {
  beforeEach(() => {
    replaceOpeningLinesAction.mockReset();
    replaceOpeningLinesAction.mockResolvedValue(REFUSED);
  });

  it('shows one page of a long set and saves all of it', async () => {
    const lines = Array.from({ length: 60 }, (_, index) =>
      openingLine({
        lineNumber: index + 1,
        branchId: `0b000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      }),
    );
    show(lines);
    expect(rows()).toHaveLength(26);
    fireEvent.change(amount(1), { target: { value: '250' } });
    save();
    await waitFor(() => {
      expect(replaceOpeningLinesAction).toHaveBeenCalled();
    });
    expect(sent()).toHaveLength(60);
    expect(sent()[0]?.amount).toBe('250');
    expect(replaceOpeningLinesAction.mock.calls[0]?.[2].get('rowVersion')).toBe('3');
  });

  it('keeps the totals up to date, and warns about a control account', () => {
    show(TWO, 'LOAN_PRINCIPAL');
    const totals = screen.getByRole('status', { name: 'Totals' });
    expect(totals).toHaveTextContent('Debits and credits are equal.');
    fireEvent.change(amount(2), { target: { value: '90.50' } });
    expect(totals).toHaveTextContent(/Debits are higher by KES\s9\.50\./);
    expect(
      screen.getByText(/Nothing gives the detail of this control account/),
    ).toBeInTheDocument();
  });

  it("points a share capital line at the members' shares", () => {
    show(TWO, 'SHARE_CAPITAL');
    expect(screen.getByText(/Must equal the branch's members' shares/)).toBeInTheDocument();
  });

  it('does not send a set it can see is wrong, and takes focus to the list', () => {
    show(TWO);
    fireEvent.change(amount(2), { target: { value: '' } });
    save();
    expect(replaceOpeningLinesAction).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Go to line 2' }));
    expect(amount(2)).toHaveFocus();
  });

  it('puts a refused row on its line, keeps the typing, and retries under the same key', async () => {
    replaceOpeningLinesAction.mockResolvedValue({
      ...REFUSED,
      rowProblems: { rows: [{ row: 2, code: 'account_not_postable' }], more: 0 },
    });
    show(TWO);
    fireEvent.change(amount(1), { target: { value: '70' } });
    save();
    expect(await screen.findByText(REFUSED.formError)).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Lines to correct' });
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    expect(within(table).getByText(/This account can't take postings/)).toBeInTheDocument();
    expect(amount(1)).toHaveValue('70');
    save();
    await waitFor(() => {
      expect(replaceOpeningLinesAction).toHaveBeenCalledTimes(2);
    });
    const key = (call: number) =>
      replaceOpeningLinesAction.mock.calls[call]?.[2].get('idempotencyKey');
    expect(key(0)).toBe(key(1));
  });

  it('keeps the typing when the change could not be confirmed', async () => {
    replaceOpeningLinesAction.mockRejectedValueOnce(new Error('offline'));
    show(TWO);
    fireEvent.change(amount(1), { target: { value: '70' } });
    save();
    expect(await screen.findByText(/We couldn't confirm this change/)).toBeInTheDocument();
    expect(amount(1)).toHaveValue('70');
  });

  it('starts with a debit and a credit, adds and removes lines, and finds by account', () => {
    show([]);
    expect(rows()).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Add line' }));
    expect(screen.getByRole('combobox', { name: 'Account, line 3' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Remove line 1' }));
    expect(rows()).toHaveLength(3);
    fireEvent.change(screen.getByRole('textbox', { name: 'Find an account' }), {
      target: { value: 'zzz' },
    });
    expect(screen.getByText('No line uses an account like that.')).toBeInTheDocument();
  });
});
