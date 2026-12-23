import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { AccountOption } from '../account-options';
import type { JournalFormValues } from '../journal-form-schema';
import { JournalWizard } from './journal-wizard';

const { createManualJournalAction, amendManualJournalAction } = vi.hoisted(() => ({
  createManualJournalAction: vi.fn(),
  amendManualJournalAction: vi.fn(),
}));
vi.mock('../journal-actions', () => ({
  createManualJournalAction: (...args: unknown[]) => createManualJournalAction(...args) as unknown,
  amendManualJournalAction: (...args: unknown[]) => amendManualJournalAction(...args) as unknown,
}));

const KEY = '7b1f6c1e-3d2a-4b7e-9f10-2c3d4e5f6a7b';
const JOURNAL = '0b000000-0000-4000-8000-000000000009';
const CASH = '0c000000-0000-4000-8000-000000000001';
const SALES = '0c000000-0000-4000-8000-000000000002';
const BANK_USD = '0c000000-0000-4000-8000-000000000003';

const OPTIONS: AccountOption[] = [
  {
    id: CASH,
    code: '1000',
    name: 'Cash on hand',
    currencyCode: 'KES',
    isMonetary: true,
    available: true,
  },
  {
    id: SALES,
    code: '4000',
    name: 'Sales revenue',
    currencyCode: 'KES',
    isMonetary: true,
    available: true,
  },
  {
    id: BANK_USD,
    code: '1100',
    name: 'USD bank',
    currencyCode: 'USD',
    isMonetary: true,
    available: true,
  },
];

const EMPTY: JournalFormValues = {
  title: '',
  narrative: '',
  externalReference: '',
  transactionDate: '',
  valueDate: '',
  postingDate: '',
  lines: [
    {
      accountId: '',
      side: 'DEBIT',
      amount: '',
      currencyCode: '',
      narrative: '',
      rate: '',
      functionalAmount: '',
    },
    {
      accountId: '',
      side: 'CREDIT',
      amount: '',
      currencyCode: '',
      narrative: '',
      rate: '',
      functionalAmount: '',
    },
  ],
};

const SAVED: JournalFormValues = {
  ...EMPTY,
  title: 'Accrue rent',
  narrative: 'September rent accrual',
  lines: [
    {
      accountId: CASH,
      side: 'DEBIT',
      amount: '10.00',
      currencyCode: 'KES',
      narrative: '',
      rate: '',
      functionalAmount: '',
    },
    {
      accountId: SALES,
      side: 'CREDIT',
      amount: '10.00',
      currencyCode: 'KES',
      narrative: '',
      rate: '',
      functionalAmount: '',
    },
  ],
};

const FAILED = {
  ok: false,
  formError: 'Something went wrong. Try again in a moment.',
  fieldErrors: {},
  code: null,
  requestId: null,
};

type User = UserEvent;

async function pick(user: User, account: number, option: RegExp) {
  await user.click(screen.getByRole('combobox', { name: `Account ${account}` }));
  await user.click(await screen.findByRole('option', { name: option }));
}

async function fillHeader(user: User) {
  await user.type(screen.getByRole('textbox', { name: 'Title' }), 'Accrue rent');
  await user.type(screen.getByRole('textbox', { name: 'Reason' }), 'September rent accrual');
}

async function continueTo(user: User, step: string) {
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await screen.findByRole('heading', { level: 2, name: step });
}

function renderWizard(props: Partial<Parameters<typeof JournalWizard>[0]> = {}) {
  return renderWithProviders(
    <JournalWizard
      mode="create"
      defaults={EMPTY}
      options={OPTIONS}
      truncated={false}
      functionalCurrency="KES"
      branchLabel="Head Office"
      cancelHref="/accounting/manual-journals"
      {...props}
    />,
  );
}

describe('JournalWizard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createManualJournalAction.mockResolvedValue(FAILED);
    amendManualJournalAction.mockResolvedValue(FAILED);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Continue on Header with a blank title shows the field error and stays', async () => {
    const user = userEvent.setup();
    renderWizard();

    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(
      await screen.findByText('Give the journal a title of up to 200 characters.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Header' })).toBeInTheDocument();
  });

  it("Continue on Lines with an unbalanced pair shows 'Debits and credits differ by 10.00.' and stays", async () => {
    const user = userEvent.setup();
    renderWizard();
    await fillHeader(user);
    await continueTo(user, 'Lines');

    await pick(user, 1, /1000 · Cash on hand/);
    await user.type(screen.getByRole('textbox', { name: 'Amount 1' }), '1000.00');
    await pick(user, 2, /4000 · Sales revenue/);
    await user.type(screen.getByRole('textbox', { name: 'Amount 2' }), '990.00');
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByText('Debits and credits differ by 10.00.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Lines' })).toBeInTheDocument();
  });

  it('a USD line with a rate fills the functional amount exactly (1000.00 × 129.5 → 129500.00)', async () => {
    const user = userEvent.setup();
    renderWizard();
    await fillHeader(user);
    await continueTo(user, 'Lines');

    await pick(user, 1, /1100 · USD bank/);
    await user.type(screen.getByRole('textbox', { name: 'Amount 1' }), '1000.00');
    await user.type(screen.getByRole('textbox', { name: 'Exchange rate 1' }), '129.5');

    expect(screen.getByRole('textbox', { name: 'Functional amount 1' })).toHaveValue('129500.00');
    expect(screen.getByRole('textbox', { name: 'Currency 1' })).toHaveValue('USD');
  });

  it('an invalid rate leaves the computed functional amount blank with a neutral note, not the calculated one', async () => {
    const user = userEvent.setup();
    renderWizard();
    await fillHeader(user);
    await continueTo(user, 'Lines');

    await pick(user, 1, /1100 · USD bank/);
    await user.type(screen.getByRole('textbox', { name: 'Amount 1' }), '1000.00');
    await user.type(screen.getByRole('textbox', { name: 'Exchange rate 1' }), '1.2.3');

    expect(screen.getByRole('textbox', { name: 'Functional amount 1' })).toHaveValue('');
    expect(screen.queryByText('Calculated from the amount and the rate.')).not.toBeInTheDocument();
    expect(
      screen.getByText('Enter a valid amount and exchange rate to calculate this.'),
    ).toBeInTheDocument();
  });

  it('with an unknown functional currency both rate inputs show and a rate alone fails both-or-neither', async () => {
    const user = userEvent.setup();
    renderWizard({ functionalCurrency: null });
    await fillHeader(user);
    await continueTo(user, 'Lines');

    await pick(user, 1, /1000 · Cash on hand/);
    await user.type(screen.getByRole('textbox', { name: 'Amount 1' }), '100.00');
    expect(screen.getByRole('textbox', { name: 'Exchange rate 1' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Functional amount 1' })).toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: 'Exchange rate 1' }), '1.5');
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(
      await screen.findByText('Give both the rate and the functional amount, or neither.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Lines' })).toBeInTheDocument();
  });

  it('Save draft dispatches FormData with linesJson, the dates as ISO and the key minted on mount, and the same key on a retry', async () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(KEY);
    const user = userEvent.setup();
    renderWizard();
    await fillHeader(user);
    await user.type(screen.getByLabelText('Transaction date'), '2026-09-07');
    await continueTo(user, 'Lines');
    await pick(user, 1, /1000 · Cash on hand/);
    await user.type(screen.getByRole('textbox', { name: 'Amount 1' }), '10.00');
    await pick(user, 2, /4000 · Sales revenue/);
    await user.type(screen.getByRole('textbox', { name: 'Amount 2' }), '10.00');
    await continueTo(user, 'Review');

    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await screen.findByText(FAILED.formError);

    expect(createManualJournalAction).toHaveBeenCalledTimes(1);
    const first = createManualJournalAction.mock.calls[0]?.[1] as FormData;
    expect(first.get('idempotencyKey')).toBe(KEY);
    expect(first.get('transactionDate')).toBe('2026-09-07');
    expect(first.get('title')).toBe('Accrue rent');
    const linesJson = first.get('linesJson');
    if (typeof linesJson !== 'string') throw new Error('linesJson is missing');
    const lines = JSON.parse(linesJson) as { accountId: string }[];
    expect(lines.map((line) => line.accountId)).toEqual([CASH, SALES]);

    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await screen.findAllByText(FAILED.formError);

    expect(createManualJournalAction).toHaveBeenCalledTimes(2);
    const retry = createManualJournalAction.mock.calls[1]?.[1] as FormData;
    expect(retry.get('idempotencyKey')).toBe(KEY);
  });

  it('a server lines error returns to the Lines step', async () => {
    const user = userEvent.setup();
    createManualJournalAction.mockResolvedValueOnce({
      ok: false,
      formError: 'Check the highlighted fields and try again.',
      fieldErrors: { lines: 'Debits and credits must be equal.' },
      code: 'accounting.unbalanced_posting',
      requestId: null,
    });
    renderWizard({ defaults: SAVED });
    await continueTo(user, 'Lines');
    await continueTo(user, 'Review');

    await user.click(screen.getByRole('button', { name: 'Save draft' }));

    expect(await screen.findByRole('heading', { level: 2, name: 'Lines' })).toBeInTheDocument();
    expect(screen.getByText('Debits and credits must be equal.')).toBeInTheDocument();
  });

  it('edit mode sends rowVersion and shows the reload link on manual_journal_stale', async () => {
    const user = userEvent.setup();
    amendManualJournalAction.mockResolvedValueOnce({
      ok: false,
      formError:
        'Someone changed this draft after you opened it. Reload it and make your changes again.',
      fieldErrors: {},
      code: 'accounting.manual_journal_stale',
      requestId: null,
    });
    renderWizard({ mode: 'edit', journalId: JOURNAL, rowVersion: 3, defaults: SAVED });
    await continueTo(user, 'Lines');
    await continueTo(user, 'Review');

    await user.click(screen.getByRole('button', { name: 'Save draft' }));

    const link = await screen.findByRole('link', { name: 'Reload draft' });
    expect(link).toHaveAttribute('href', `/accounting/manual-journals/${JOURNAL}/edit`);
    expect(amendManualJournalAction).toHaveBeenCalledTimes(1);
    expect(amendManualJournalAction.mock.calls[0]?.[0]).toBe(JOURNAL);
    const sent = amendManualJournalAction.mock.calls[0]?.[2] as FormData;
    expect(sent.get('rowVersion')).toBe('3');
    expect(createManualJournalAction).not.toHaveBeenCalled();
  });
});
