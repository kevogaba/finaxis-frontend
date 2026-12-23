import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { RegulatoryBinding } from '../binding-contract';
import { BindingHistoryTable, type BindingHistoryRow } from './binding-history-table';

const CALLER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const NAMES = new Map([[OTHER, 'Wanjiku Kamau']]);
const PACK_NAMES = new Map([['KE-SASRA-NWDT', 'Kenya NWDT']]);

const binding = (overrides: Partial<RegulatoryBinding>): RegulatoryBinding => ({
  id: '33333333-3333-4333-8333-333333333333',
  organisationId: '44444444-4444-4444-8444-444444444444',
  packId: '55555555-5555-4555-8555-555555555555',
  regulatoryPackCode: 'KE-SASRA-NWDT',
  status: 'ACTIVE',
  effectiveFrom: '01-01-2026',
  effectiveTo: null,
  requestedBy: OTHER,
  requestedAt: '2026-01-01T09:00:00+03:00',
  decidedBy: OTHER,
  decidedAt: '2026-01-02T10:30:00+03:00',
  decisionReason: null,
  ...overrides,
});

const table = (rows: BindingHistoryRow[], timeZone = 'Africa/Nairobi') =>
  renderWithProviders(
    <BindingHistoryTable
      rows={rows}
      callerId={CALLER}
      names={NAMES}
      packNames={PACK_NAMES}
      timeZone={timeZone}
    />,
  );

describe('BindingHistoryTable', () => {
  it('lists each binding with its pack name and code, status, period and who acted, as a focusable region', () => {
    table([{ binding: binding({ requestedBy: CALLER }), actions: null }]);

    const region = screen.getByRole('region', { name: 'Regulatory pack history table' });
    expect(region).toHaveAttribute('tabindex', '0');
    expect(within(region).getByText('Kenya NWDT (KE-SASRA-NWDT)')).toBeInTheDocument();
    expect(within(region).getByText('Approved')).toBeInTheDocument();
    // The period's start; the request was made the same day.
    expect(within(region).getAllByText('1 Jan 2026')).toHaveLength(2);
    expect(within(region).getByText('You')).toBeInTheDocument();
    expect(within(region).getByText('Wanjiku Kamau')).toBeInTheDocument();
  });

  it('shows an instant in the institution zone, as the formatter writes it', () => {
    table([{ binding: binding({}), actions: null }]);
    // 10:30 in Nairobi, the offset the platform recorded.
    expect(screen.getByText('10:30')).toBeInTheDocument();
  });

  it('shows a future-dated approval by its start, and a dash for a refusal that never had one', () => {
    table([
      { binding: binding({ effectiveFrom: '01-03-2027', effectiveTo: null }), actions: null },
      {
        binding: binding({
          id: '66666666-6666-4666-8666-666666666666',
          status: 'REJECTED',
          effectiveFrom: null,
          decisionReason: 'Wrong licence.',
        }),
        actions: null,
      },
    ]);
    expect(screen.getByText('1 Mar 2027')).toBeInTheDocument();
    const refused = screen.getByText('Wrong licence.').closest('tr');
    expect(refused).not.toBeNull();
    expect(within(refused as HTMLElement).getByText('—')).toBeInTheDocument();
  });

  it('falls back to the bare code and "Unnamed person" when a name is not known, never an id fragment', () => {
    renderWithProviders(
      <BindingHistoryTable
        rows={[
          {
            binding: binding({
              regulatoryPackCode: 'KE-SASRA-DT',
              requestedBy: '77777777-7777-4777-8777-777777777777',
            }),
            actions: null,
          },
        ]}
        callerId={CALLER}
        names={new Map()}
        packNames={new Map()}
        timeZone="UTC"
      />,
    );
    expect(screen.getByText('KE-SASRA-DT')).toBeInTheDocument();
    const row = screen.getByText('KE-SASRA-DT').closest('tr');
    if (row === null) throw new Error('the row of the pack is not rendered');
    expect(within(row).getAllByText('Unnamed person').length).toBeGreaterThan(0);
    expect(screen.queryByText('77777777')).not.toBeInTheDocument();
  });

  it('shows the decision column only when a row has actions', () => {
    table([{ binding: binding({}), actions: <span>Decide here</span> }]);
    expect(screen.getByRole('columnheader', { name: 'Decision' })).toBeInTheDocument();
    expect(screen.getByText('Decide here')).toBeInTheDocument();
  });
});
