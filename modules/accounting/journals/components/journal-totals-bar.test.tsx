import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { JournalTotalsBar } from './journal-totals-bar';

const line = (
  side: 'DEBIT' | 'CREDIT',
  amount: string,
  currencyCode: string,
  functionalAmount = '',
) => ({ side, amount, currencyCode, functionalAmount });

describe('JournalTotalsBar', () => {
  it('totals a large amount digit for digit', () => {
    renderWithProviders(
      <JournalTotalsBar
        functionalCurrency="KES"
        lines={[
          line('DEBIT', '98765432109876543.21', 'KES'),
          line('CREDIT', '98765432109876543.21', 'KES'),
        ]}
      />,
    );

    const bar = screen.getByRole('status');
    expect(within(bar).getByText('Debit total').nextSibling).toHaveTextContent(
      '98,765,432,109,876,543.21',
    );
    expect(within(bar).getByText('Credit total').nextSibling).toHaveTextContent(
      '98,765,432,109,876,543.21',
    );
    expect(within(bar).getByText('Difference').nextSibling).toHaveTextContent('0.00');
  });

  it('shows the difference when the sides differ', () => {
    renderWithProviders(
      <JournalTotalsBar
        functionalCurrency="KES"
        lines={[line('DEBIT', '1000.00', 'KES'), line('CREDIT', '990.00', 'KES')]}
      />,
    );

    expect(screen.getByRole('status')).toHaveTextContent('10.00');
  });

  it('says the balance is checked later while a foreign line has no rate', () => {
    renderWithProviders(
      <JournalTotalsBar
        functionalCurrency="KES"
        lines={[line('DEBIT', '100.00', 'USD'), line('CREDIT', '100.00', 'KES')]}
      />,
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      'The balance is checked when every foreign-currency line has its rate.',
    );
  });

  it('counts a foreign line by its functional amount', () => {
    renderWithProviders(
      <JournalTotalsBar
        functionalCurrency="KES"
        lines={[line('DEBIT', '1000.00', 'USD', '129500.00'), line('CREDIT', '129500.00', 'KES')]}
      />,
    );

    expect(screen.getByRole('status')).not.toHaveTextContent('The balance is checked');
    expect(screen.getByText('Difference').nextSibling).toHaveTextContent('0.00');
  });
});
