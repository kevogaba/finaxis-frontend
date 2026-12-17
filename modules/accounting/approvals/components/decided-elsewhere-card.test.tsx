import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { DecidedElsewhereCard } from './decided-elsewhere-card';

describe('DecidedElsewhereCard', () => {
  it('shows only the links the holder may use', () => {
    renderWithProviders(<DecidedElsewhereCard accounts periods={false} />);
    const card = screen.getByRole('region', { name: 'Decided elsewhere' });
    expect(within(card).getByRole('link', { name: 'Open the chart of accounts' })).toHaveAttribute(
      'href',
      '/accounting/accounts',
    );
    expect(within(card).queryByRole('link', { name: 'Open the fiscal calendar' })).toBeNull();
    expect(
      within(card).getByText(
        'Accounts waiting for approval show their status in the chart of accounts.',
      ),
    ).toBeInTheDocument();
    expect(within(card).queryByText(/Period close requests/)).toBeNull();
  });

  it('shows the fiscal calendar link for a period closer', () => {
    renderWithProviders(<DecidedElsewhereCard accounts={false} periods />);
    const card = screen.getByRole('region', { name: 'Decided elsewhere' });
    expect(within(card).getByRole('link', { name: 'Open the fiscal calendar' })).toHaveAttribute(
      'href',
      '/accounting/fiscal',
    );
    expect(
      within(card).getByText("Period close requests are decided on each period's record."),
    ).toBeInTheDocument();
  });

  it('renders nothing with neither', () => {
    const { container } = renderWithProviders(
      <DecidedElsewhereCard accounts={false} periods={false} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
