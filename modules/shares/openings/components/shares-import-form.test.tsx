import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { SHARES_CSV_HEADER } from '../opening-shares-csv';
import { SharesImportForm } from './shares-import-form';

const { importMemberShares } = vi.hoisted(() => ({
  importMemberShares: vi.fn<(previous: unknown, formData: FormData) => Promise<unknown>>(),
}));
vi.mock('../opening-shares-actions', () => ({ importMemberShares }));

const GOOD = `${SHARES_CSV_HEADER}\r\nGF-000005,ORDINARY,5000,\r\n`;
const BRANCH = '1a000000-0000-4000-8000-000000000001';

const answer = (more: object = {}) => ({
  ok: true,
  report: {
    loaded: false,
    rowCount: 1,
    problemCount: 0,
    problems: [],
    overCapCount: 0,
    overCapRows: [],
    capChecked: true,
    totals: [{ branchId: BRANCH, currencyCode: 'KES', amount: '30000.00', accounts: 3 }],
    ...more,
  },
});
const failure = {
  ok: false,
  formError: 'The ledger was busy.',
  fieldErrors: {},
  code: 'accounting.posting_retries_exhausted',
  requestId: null,
};

function show() {
  renderWithProviders(
    <SharesImportForm
      batchId="ed000000-0000-4000-8000-000000000001"
      branchNames={{ [BRANCH]: 'Westlands' }}
      contextOrganisationId="org"
    />,
  );
}
const choose = (text: string) => {
  fireEvent.change(screen.getByLabelText('CSV file'), {
    target: { files: [new File([text], 'shares.csv', { type: 'text/csv' })] },
  });
};
const button = (name: string) => screen.findByRole('button', { name });
const sent = (call: number, name: string) => importMemberShares.mock.calls[call]?.[1].get(name);

describe('SharesImportForm', () => {
  beforeEach(() => {
    importMemberShares.mockReset();
  });

  it('refuses a wrong header before sending anything', async () => {
    show();
    choose('a,b\n1,2');
    const alert = (await screen.findByText(/expected header/)).closest('[role="alert"]');
    await waitFor(() => {
      expect(alert).toHaveFocus();
    });
    expect(screen.queryByRole('button', { name: 'Check file' })).toBeNull();
  });

  it('offers to load only a file that passed the check, with what it would total', async () => {
    importMemberShares.mockResolvedValue(answer());
    show();
    choose(GOOD);
    fireEvent.click(await button('Check file'));
    expect(await screen.findByText(/1 row can be loaded/)).toBeInTheDocument();
    expect(screen.getByText(/^Westlands: KES\s30,000\.00 for 3 accounts$/)).toBeInTheDocument();
    expect(sent(0, 'checkOnly')).toBe('true');
    expect(JSON.parse(sent(0, 'csv') as string)).toBe(GOOD);
    fireEvent.click(await button("Load members' shares"));
    await waitFor(() => {
      expect(importMemberShares).toHaveBeenCalledTimes(2);
    });
    expect(sent(1, 'checkOnly')).toBe('false');
  });

  it('retries a load that failed under the same key', async () => {
    importMemberShares.mockResolvedValueOnce(answer()).mockResolvedValue(failure);
    show();
    choose(GOOD);
    fireEvent.click(await button('Check file'));
    fireEvent.click(await button("Load members' shares"));
    expect(await screen.findByText(/The ledger was busy/)).toBeInTheDocument();
    fireEvent.click(await button("Load members' shares"));
    await waitFor(() => {
      expect(importMemberShares).toHaveBeenCalledTimes(3);
    });
    expect(sent(2, 'checkOnly')).toBe('false');
    expect(sent(2, 'idempotencyKey')).toBe(sent(1, 'idempotencyKey'));
  });

  it('checks again after rows were refused, and warns about the most one member may hold', async () => {
    importMemberShares
      .mockResolvedValueOnce(
        answer({ problemCount: 1, problems: [{ row: 2, code: 'member_unknown' }], totals: [] }),
      )
      .mockResolvedValue(answer({ overCapCount: 1, overCapRows: [2] }));
    show();
    choose(GOOD);
    fireEvent.click(await button('Check file'));
    expect(await screen.findByText(/No admitted member who is staying/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: "Load members' shares" })).toBeNull();
    fireEvent.click(await button('Check file'));
    expect(await screen.findByText(/^Row 2 would leave a member with more/)).toBeInTheDocument();
    expect(await button("Load members' shares")).toBeEnabled();
  });

  it('forgets the answer once another file is chosen', async () => {
    importMemberShares.mockResolvedValue(answer());
    show();
    choose(GOOD);
    fireEvent.click(await button('Check file'));
    await screen.findByText(/can be loaded/);
    choose(`${GOOD}GF-000006,ORDINARY,1,\r\n`);
    expect(await button('Check file')).toBeEnabled();
    expect(screen.queryByText(/can be loaded/)).toBeNull();
  });
});
