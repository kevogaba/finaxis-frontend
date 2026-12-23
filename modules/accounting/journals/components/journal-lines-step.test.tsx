import { describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { renderWithProviders } from '@/test/test-utils';
import type { AccountOption } from '../account-options';
import type { JournalFormValues, JournalLineFormValues } from '../journal-form-schema';
import { JournalLinesStep } from './journal-lines-step';

const CASH = '0c000000-0000-4000-8000-000000000001';
const BANK_USD = '0c000000-0000-4000-8000-000000000002';
const STOCK_USD = '0c000000-0000-4000-8000-000000000009';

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
    id: BANK_USD,
    code: '1100',
    name: 'USD bank',
    currencyCode: 'USD',
    isMonetary: true,
    available: true,
  },
  {
    id: STOCK_USD,
    code: '1200',
    name: 'USD stock',
    currencyCode: 'USD',
    isMonetary: false,
    available: true,
  },
];

const blankLine = (index: number): JournalLineFormValues => ({
  accountId: '',
  side: index % 2 === 0 ? 'DEBIT' : 'CREDIT',
  amount: '',
  currencyCode: '',
  narrative: '',
  rate: '',
  functionalAmount: '',
});

function Harness({ rows = 2 }: { rows?: number }) {
  const form = useForm<JournalFormValues>({
    defaultValues: {
      title: '',
      narrative: '',
      externalReference: '',
      transactionDate: '',
      valueDate: '',
      postingDate: '',
      lines: Array.from({ length: rows }, (_, index) => blankLine(index)),
    },
  });
  return (
    <JournalLinesStep
      control={form.control}
      setValue={form.setValue}
      trigger={form.trigger}
      errors={form.formState.errors}
      options={OPTIONS}
      truncated={false}
      functionalCurrency="KES"
    />
  );
}

describe('JournalLinesStep', () => {
  it('Add line stops at 200 with its reason', () => {
    renderWithProviders(<Harness rows={200} />);

    expect(screen.getByRole('button', { name: 'Add line' })).toBeDisabled();
    expect(screen.getByText('A journal can have at most 200 lines.')).toBeInTheDocument();
  }, 30_000);

  it('Remove is disabled at 2 lines', () => {
    renderWithProviders(<Harness />);

    expect(screen.getByRole('button', { name: 'Remove line 1' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove line 2' })).toBeDisabled();
  });

  it('choosing a USD account sets the currency to USD', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);

    await user.click(screen.getByRole('combobox', { name: 'Account 1' }));
    await user.click(await screen.findByRole('option', { name: /1100 · USD bank/ }));

    expect(screen.getByRole('textbox', { name: 'Currency 1' })).toHaveValue('USD');
  });

  it('offers settlement at the carrying value only on a foreign monetary account, and clears it when the account changes', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    const NAME = { name: 'Settles at the carrying value, line 1' };
    const settles = () => screen.queryByRole('checkbox', NAME);
    const choose = async (name: RegExp) => {
      await user.click(screen.getByRole('combobox', { name: 'Account 1' }));
      await user.click(await screen.findByRole('option', { name }));
    };

    expect(settles()).toBeNull();
    await choose(/1100 · USD bank/);
    expect(settles()).not.toBeChecked();
    await user.click(screen.getByRole('checkbox', NAME));
    expect(settles()).toBeChecked();

    await choose(/1200 · USD stock/);
    expect(settles()).toBeNull();
    await choose(/1100 · USD bank/);
    expect(settles()).not.toBeChecked();
  });
});
