import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { AccountOption } from '../account-options';
import type { JournalFormValues } from '../journal-form-schema';
import { JournalReviewStep } from './journal-review-step';

const CASH = '0c000000-0000-4000-8000-000000000001';
const SALES = '0c000000-0000-4000-8000-000000000002';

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
];

const VALUES: JournalFormValues = {
  title: 'Accrue rent',
  narrative: 'September rent accrual',
  externalReference: 'INV-7',
  transactionDate: '2026-09-07',
  valueDate: '',
  postingDate: '',
  lines: [
    {
      accountId: CASH,
      side: 'DEBIT',
      amount: '1000.00',
      currencyCode: 'KES',
      narrative: '',
      rate: '',
      functionalAmount: '',
    },
    {
      accountId: SALES,
      side: 'CREDIT',
      amount: '1000.00',
      currencyCode: 'KES',
      narrative: '',
      rate: '',
      functionalAmount: '',
    },
  ],
};

describe('JournalReviewStep', () => {
  it('names each line account and sends Edit back to its step', async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    renderWithProviders(
      <JournalReviewStep
        values={VALUES}
        options={OPTIONS}
        functionalCurrency="KES"
        branchLabel="Head Office"
        pending={false}
        onEdit={onEdit}
      />,
    );

    const table = screen.getByRole('table', { name: 'Journal lines' });
    expect(within(table).getByText('1000 · Cash on hand')).toBeInTheDocument();
    expect(within(table).getByText('4000 · Sales revenue')).toBeInTheDocument();
    expect(screen.getByText('Accrue rent')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit lines' }));
    expect(onEdit).toHaveBeenCalledWith(1);
  });
});
