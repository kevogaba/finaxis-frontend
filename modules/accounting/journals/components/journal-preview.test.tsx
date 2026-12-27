import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { journalPreviewSchema } from '../journal-contract';
import { JournalPreview } from './journal-preview';

const line = (number: number, side: string, more: object = {}) => ({
  line_number: number,
  account_id: `11111111-1111-4111-8111-11111111111${String(number)}`,
  account_code: `10${String(number)}0`,
  account_name: `Account ${String(number)}`,
  side,
  amount: '52800.000000',
  currency_code: 'KES',
  narrative: null,
  functional_per_unit_rate: '1.0000000000',
  functional_amount: '52800.000000',
  market_functional_amount: null,
  settles_at_carrying: false,
  added_on_posting: false,
  ...more,
});
const SETTLEMENT = [
  line(1, 'DEBIT'),
  line(2, 'CREDIT', {
    amount: '400.000000',
    currency_code: 'USD',
    functional_per_unit_rate: '132.0000000000',
    functional_amount: '51800.000000',
    market_functional_amount: '52800.000000',
    settles_at_carrying: true,
  }),
  line(3, 'CREDIT', {
    amount: '1000.000000',
    functional_amount: '1000.000000',
    added_on_posting: true,
  }),
];
const show = (lines: object[], problems: string[] = [], status = 'DRAFT') =>
  renderWithProviders(
    <JournalPreview
      status={status}
      preview={journalPreviewSchema.parse({
        functional_currency_code: 'KES',
        lines,
        total_debit_functional: null,
        total_credit_functional: null,
        problems: problems.map((code) => ({ code, detail: 'Backend words.' })),
      })}
    />,
  );

describe('JournalPreview', () => {
  it('says a journal is ready, and does not repeat lines that post as they are', () => {
    show([line(1, 'DEBIT'), line(2, 'CREDIT')]);
    expect(
      screen.getByText('As things stand now, this journal can be posted.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows the realised gain that posting a settlement adds', () => {
    show(SETTLEMENT);
    const table = within(screen.getByRole('table', { name: 'Lines as they will post' }));
    expect(table.getByText('Added on posting: the realised gain')).toBeInTheDocument();
    expect(table.getByText('Worth KES 52,800.00 at the rate given')).toBeInTheDocument();
    expect(table.getByText('KES 51,800.00')).toBeInTheDocument();
    expect(screen.getByText('Balanced')).toBeInTheDocument();
  });

  it('names what stands in the way in its own words, and hides lines it could not settle', () => {
    show(SETTLEMENT.slice(0, 2), [
      'accounting.fiscal_period_closed',
      'accounting.settlement_not_reducing',
    ]);
    const list = within(screen.getByRole('list', { name: 'What stands in the way' }));
    expect(list.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByText('Backend words.')).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText(/could not be posted\. Put these right first/)).toBeInTheDocument();
  });

  it('tells an approver that approving would be refused', () => {
    show([line(1, 'DEBIT')], ['accounting.fiscal_period_closed'], 'PENDING_APPROVAL');
    expect(screen.getByText('Approving this journal now would be refused.')).toBeInTheDocument();
  });
});
