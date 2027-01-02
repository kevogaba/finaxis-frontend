import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { OPENING_CSV_HEADER } from '../opening-csv';
import { BATCH_ID } from '../opening-fixtures';
import { OpeningImportForm } from './opening-import-form';

const { importOpeningLinesAction } = vi.hoisted(() => ({
  importOpeningLinesAction:
    vi.fn<(id: string, previous: unknown, formData: FormData) => Promise<unknown>>(),
}));
vi.mock('../opening-actions', () => ({ importOpeningLinesAction }));

const GOOD = `${OPENING_CSV_HEADER}\r\n1000,,KES,DEBIT,1.00,,\r\n`;

function show(lineCount = 131) {
  renderWithProviders(
    <OpeningImportForm batchId={BATCH_ID} rowVersion={4} lineCount={lineCount} />,
  );
}
const choose = (text: string, name = 'balances.csv') => {
  fireEvent.change(screen.getByLabelText('CSV file'), {
    target: { files: [new File([text], name, { type: 'text/csv' })] },
  });
};
const importButton = () => screen.queryByRole('button', { name: /^Import/ });
const send = () => screen.getByRole('button', { name: 'Import and replace lines' });
const sent = (call: number, name: string) =>
  importOpeningLinesAction.mock.calls[call]?.[2].get(name);

describe('OpeningImportForm', () => {
  beforeEach(() => {
    importOpeningLinesAction.mockReset();
    importOpeningLinesAction.mockResolvedValue({
      ok: false,
      formError: 'Some rows were not accepted.',
      fieldErrors: {},
      code: 'accounting.opening_import_invalid',
      requestId: null,
      rowProblems: {
        rows: [
          { row: 4, code: 'account_unknown' },
          { row: 9, code: 'rate_invalid' },
        ],
        more: 5,
      },
    });
  });

  it('says that it replaces every line, and sends nothing without a file', () => {
    show();
    expect(
      screen.getByText('This draft has 131 lines. Importing a file replaces all of them.'),
    ).toBeInTheDocument();
    expect(importButton()).toBeNull();
  });

  it('has nothing to replace in an empty draft', async () => {
    show(0);
    expect(screen.queryByText(/replaces all of them/)).not.toBeInTheDocument();
    choose(GOOD);
    expect(await screen.findByRole('button', { name: 'Import lines' })).toBeEnabled();
  });

  it('refuses a wrong header before sending, and takes focus to why', async () => {
    show();
    choose('code,amount\n1,2');
    const alert = (await screen.findByText(/expected header/)).closest('[role="alert"]');
    await waitFor(() => {
      expect(alert).toHaveFocus();
    });
    expect(importButton()).toBeNull();
  });

  it('sends the text unchanged and lists the refused rows as the file numbers them', async () => {
    show();
    choose(GOOD);
    expect(await screen.findByText('balances.csv: 1 line after the header.')).toBeInTheDocument();
    fireEvent.click(send());
    expect(await screen.findByText('Some rows were not accepted.')).toBeInTheDocument();
    expect(JSON.parse(sent(0, 'csv') as string)).toBe(GOOD);
    expect(sent(0, 'rowVersion')).toBe('4');
    const rows = within(screen.getByRole('table', { name: 'Rows to correct' })).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(rows[1]).toHaveTextContent(/^4This account isn't in the chart/);
    expect(screen.getByText(/^5 more rows have problems/)).toBeInTheDocument();
  });

  it('retries a file under its key, and gives a corrected file a new one', async () => {
    show();
    choose(GOOD);
    await screen.findByText(/1 line after/);
    fireEvent.click(send());
    await screen.findByText('Some rows were not accepted.');
    fireEvent.click(send());
    await waitFor(() => {
      expect(importOpeningLinesAction).toHaveBeenCalledTimes(2);
    });
    expect(sent(1, 'idempotencyKey')).toBe(sent(0, 'idempotencyKey'));
    await screen.findByText('Some rows were not accepted.');
    choose(`${GOOD}1100,,KES,CREDIT,1.00,,\r\n`);
    await screen.findByText(/2 lines after/);
    expect(screen.queryByText('Some rows were not accepted.')).not.toBeInTheDocument();
    fireEvent.click(send());
    await waitFor(() => {
      expect(importOpeningLinesAction).toHaveBeenCalledTimes(3);
    });
    expect(sent(2, 'idempotencyKey')).not.toBe(sent(0, 'idempotencyKey'));
  });

  it('never sends the earlier file while another is read, and keeps the last one chosen', async () => {
    const slowFile = (name: string) => {
      const file = new File([GOOD], name, { type: 'text/csv' });
      const { promise, resolve } = Promise.withResolvers<string>();
      vi.spyOn(file, 'text').mockReturnValue(promise);
      const finish = () =>
        act(async () => {
          resolve(GOOD);
          await promise;
        });
      return { file, finish };
    };
    const pick = (file: File) =>
      fireEvent.change(screen.getByLabelText('CSV file'), { target: { files: [file] } });
    show();
    choose(GOOD, 'first.csv');
    await screen.findByText(/^first.csv: 1 line after/);

    const second = slowFile('second.csv');
    const third = slowFile('third.csv');
    pick(second.file);
    expect(importButton()).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Reading second.csv…');
    pick(third.file);
    await third.finish();
    expect(screen.getByRole('status')).toHaveTextContent(/^third.csv: 1 line after/);
    await second.finish();
    expect(screen.getByRole('status')).toHaveTextContent(/^third.csv: 1 line after/);
    expect(send()).toBeEnabled();
  });
});
