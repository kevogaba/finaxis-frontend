import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { RegulatoryPack } from '../pack-contract';
import { PackTable } from './pack-table';

/** The cells of the row at `index` of `rows`; a missing row fails the test rather than reading undefined. */
function cellsAt(rows: HTMLElement[], index: number): HTMLElement[] {
  const row = rows[index];
  if (row === undefined) throw new Error(`no row ${index}`);
  return within(row).getAllByRole('cell');
}

const pack = (overrides: Partial<RegulatoryPack>): RegulatoryPack => ({
  id: '18000000-0000-4000-8000-000000000004',
  packCode: 'KE-SASRA-NWDT',
  marketCode: 'KE',
  regulator: 'SASRA',
  licenceClass: 'NWDT',
  name: 'Kenya specified non-deposit-taking Sacco societies (LN 82 of 2020)',
  status: 'ACTIVE',
  ...overrides,
});

describe('PackTable', () => {
  it('lists each pack by its code, name, market and status, the code linking to its record', () => {
    renderWithProviders(
      <PackTable
        packs={[
          pack({}),
          pack({
            id: '18000000-0000-4000-8000-000000000001',
            packCode: 'TZ-TCDC-TIER3A',
            marketCode: 'TZ',
            name: 'Tanzania Tier 3 SACCOS, category A licence (GN 675 of 2019)',
            status: 'RETIRED',
          }),
        ]}
      />,
    );

    const region = screen.getByRole('region', { name: 'Regulatory packs table' });
    expect(region).toHaveAttribute('tabindex', '0');
    const rows = within(region).getAllByRole('row');
    expect(rows).toHaveLength(3);

    const kenya = cellsAt(rows, 1);
    expect(kenya[0]).toHaveTextContent(/^KE-SASRA-NWDT$/);
    expect(within(region).getByRole('link', { name: 'KE-SASRA-NWDT' })).toHaveAttribute(
      'href',
      '/platform-admin/regulatory-packs/18000000-0000-4000-8000-000000000004',
    );
    expect(kenya[1]).toHaveTextContent(
      /^Kenya specified non-deposit-taking Sacco societies \(LN 82 of 2020\)$/,
    );
    expect(kenya[2]).toHaveTextContent(/^KE · Kenya$/);
    expect(kenya[3]).toHaveTextContent(/^Active$/);

    const tanzania = cellsAt(rows, 2);
    expect(tanzania[3]).toHaveTextContent(/^Retired$/);
  });
});
