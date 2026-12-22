import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { PackParameter } from '../pack-contract';
import { VersionParameterTable } from './version-parameter-table';

/** The cells of the row at `index` of `rows`; a missing row fails the test rather than reading undefined. */
function cellsAt(rows: HTMLElement[], index: number): HTMLElement[] {
  const row = rows[index];
  if (row === undefined) throw new Error(`no row ${index}`);
  return within(row).getAllByRole('cell');
}

describe('VersionParameterTable', () => {
  it('lists each parameter by its label in key order, its value by type, and its source', () => {
    const parameters: PackParameter[] = [
      {
        key: 'min_liquidity_ratio_pct',
        valueType: 'PERCENT',
        value: '10',
        sourceCitation: 'GN 675 of 2019, reg 46(1)',
      },
      {
        key: 'default_language',
        valueType: 'LANGUAGE',
        value: 'en',
        sourceCitation: 'ADR 0060 W7',
      },
    ];
    renderWithProviders(<VersionParameterTable parameters={parameters} />);

    const region = screen.getByRole('region', { name: 'Parameters table' });
    const rows = within(region).getAllByRole('row');
    const first = cellsAt(rows, 1);
    expect(first[0]).toHaveTextContent(/^Default language$/);
    expect(first[1]).toHaveTextContent(/^en$/);
    expect(first[2]).toHaveTextContent(/^ADR 0060 W7$/);

    const second = cellsAt(rows, 2);
    expect(second[0]).toHaveTextContent(/^Min liquidity ratio pct$/);
    expect(second[1]).toHaveTextContent(/^10%$/);
    expect(second[2]).toHaveTextContent(/^GN 675 of 2019, reg 46\(1\)$/);
  });
});
