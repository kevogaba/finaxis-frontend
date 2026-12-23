import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { PackDifference } from '../pack-contract';
import { VersionDiffTable } from './version-diff-table';

/** The cells of the row at `index` of `rows`; a missing row fails the test rather than reading undefined. */
function cellsAt(rows: HTMLElement[], index: number): HTMLElement[] {
  const row = rows[index];
  if (row === undefined) throw new Error(`no row ${index}`);
  return within(row).getAllByRole('cell');
}

const DIFFERENCES: PackDifference[] = [
  {
    key: 'min_core_capital_amount',
    kind: 'CHANGED',
    before: {
      valueType: 'MONEY',
      value: { amount: '5000000', currency: 'KES' },
      sourceCitation: 'LN 82 of 2020, reg 11(1)(a)',
    },
    after: {
      valueType: 'MONEY',
      value: { amount: '6000000', currency: 'KES' },
      sourceCitation: 'LN 82 of 2020, reg 11(1)(a) (as amended)',
    },
  },
  {
    key: 'min_liquidity_ratio_pct',
    kind: 'ADDED',
    before: null,
    after: { valueType: 'PERCENT', value: '12', sourceCitation: 'LN 82 of 2020, reg 46(1)' },
  },
];

describe('VersionDiffTable', () => {
  it('shows each changed key with its change, and both sides with their citations', () => {
    renderWithProviders(<VersionDiffTable differences={DIFFERENCES} />);

    const region = screen.getByRole('region', { name: 'Changes table' });
    const rows = within(region).getAllByRole('row');
    const changed = cellsAt(rows, 1);
    expect(changed[0]).toHaveTextContent(/^Min core capital amount$/);
    expect(changed[1]).toHaveTextContent(/^Changed$/);
    expect(changed[2]).toHaveTextContent(/^KES 5,000,000\.00LN 82 of 2020, reg 11\(1\)\(a\)$/);
    expect(changed[3]).toHaveTextContent(
      /^KES 6,000,000\.00LN 82 of 2020, reg 11\(1\)\(a\) \(as amended\)$/,
    );
  });

  it('shows a dash for the side an added key does not have, and a percent with its sign', () => {
    renderWithProviders(<VersionDiffTable differences={DIFFERENCES} />);

    const region = screen.getByRole('region', { name: 'Changes table' });
    const added = cellsAt(within(region).getAllByRole('row'), 2);
    expect(added[1]).toHaveTextContent(/^Added$/);
    expect(added[2]).toHaveTextContent(/^—$/);
    expect(added[3]).toHaveTextContent(/^12%LN 82 of 2020, reg 46\(1\)$/);
  });
});
