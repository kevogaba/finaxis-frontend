import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { renderWithProviders } from '@/test/test-utils';
import type { AccountOption } from '../account-options';
import { AccountPicker } from './account-picker';
import type { JournalFormValues } from '../journal-form-schema';

const CASH = '0c000000-0000-4000-8000-000000000001';
const SALES = '0c000000-0000-4000-8000-000000000002';
const CONTROL = '0c000000-0000-4000-8000-000000000003';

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
    id: CONTROL,
    code: '5000',
    name: 'Receivables',
    currencyCode: 'KES',
    isMonetary: true,
    available: false,
  },
];

function Harness({
  options = OPTIONS,
  truncated = false,
  onChoose,
}: {
  options?: AccountOption[];
  truncated?: boolean;
  onChoose?: (option: AccountOption | null) => void;
}) {
  const { control, trigger } = useForm<JournalFormValues>({
    defaultValues: {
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
      ],
    },
  });
  return (
    <AccountPicker
      control={control}
      trigger={trigger}
      name="lines.0.accountId"
      label="Account 1"
      options={options}
      truncated={truncated}
      onChoose={onChoose}
    />
  );
}

describe('AccountPicker', () => {
  it('matches by code and by name', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);

    const input = screen.getByRole('combobox', { name: 'Account 1' });
    await user.click(input);
    await user.type(input, 'sales');
    expect(await screen.findByRole('option', { name: /4000 · Sales revenue/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /1000 · Cash on hand/ })).toBeNull();

    await user.clear(input);
    await user.type(input, '1000');
    expect(await screen.findByRole('option', { name: /1000 · Cash on hand/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /4000 · Sales revenue/ })).toBeNull();
  });

  it('shows the 500-account note when truncated', () => {
    renderWithProviders(<Harness truncated />);

    expect(
      screen.getByText(
        'Not every account of the chart is listed here. If an account is missing, ask for an account search (AG-8).',
      ),
    ).toBeInTheDocument();
  });

  it('an unavailable account renders disabled with its label', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);

    await user.click(screen.getByRole('combobox', { name: 'Account 1' }));
    const unavailable = await screen.findByRole('option', {
      name: '5000 · Receivables (not available for new lines)',
    });
    expect(unavailable).toHaveAttribute('aria-disabled', 'true');
  });

  it('reports the chosen option to its caller', async () => {
    const user = userEvent.setup();
    const onChoose = vi.fn();
    renderWithProviders(<Harness onChoose={onChoose} />);

    await user.click(screen.getByRole('combobox', { name: 'Account 1' }));
    await user.click(await screen.findByRole('option', { name: /4000 · Sales revenue/ }));

    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ id: SALES }));
  });
});
