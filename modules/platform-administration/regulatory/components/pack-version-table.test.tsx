import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { RegulatoryPackVersion } from '../pack-contract';
import { PackVersionTable } from './pack-version-table';

/** The cells of the row at `index` of `rows`; a missing row fails the test rather than reading undefined. */
function cellsAt(rows: HTMLElement[], index: number): HTMLElement[] {
  const row = rows[index];
  if (row === undefined) throw new Error(`no row ${index}`);
  return within(row).getAllByRole('cell');
}

const PACK_ID = '18000000-0000-4000-8000-000000000004';

const version = (overrides: Partial<RegulatoryPackVersion>): RegulatoryPackVersion => ({
  id: '18100000-0000-4000-8000-000000000402',
  packId: PACK_ID,
  versionNumber: 2,
  status: 'APPROVED',
  statusReason: null,
  effectiveFrom: '01-01-2027',
  effectiveTo: null,
  changeSummary: 'Weekend days and the capital amount',
  parameterRevision: 1,
  contentDigest: null,
  proposedBy: '55555555-5555-4555-8555-555555555555',
  submittedBy: null,
  submittedAt: null,
  approvedBy: null,
  approvedAt: null,
  ...overrides,
});

describe('PackVersionTable', () => {
  it('shows each version with its number linking to its record, status, dates and change summary', () => {
    renderWithProviders(
      <PackVersionTable
        packId={PACK_ID}
        versions={[
          version({}),
          version({
            id: '18100000-0000-4000-8000-000000000401',
            versionNumber: 1,
            status: 'SUPERSEDED',
            effectiveFrom: '01-01-2026',
            effectiveTo: '31-12-2026',
            changeSummary: 'First version',
          }),
        ]}
      />,
    );

    const region = screen.getByRole('region', { name: 'Pack versions table' });
    const rows = within(region).getAllByRole('row');
    const current = cellsAt(rows, 1);
    expect(current[0]).toHaveTextContent(/^Version 2$/);
    expect(within(region).getByRole('link', { name: 'Version 2' })).toHaveAttribute(
      'href',
      `/platform-admin/regulatory-packs/${PACK_ID}/versions/18100000-0000-4000-8000-000000000402`,
    );
    expect(current[1]).toHaveTextContent(/^Approved$/);
    expect(current[2]).toHaveTextContent(/^Fri, 1 Jan 2027$/);
    expect(current[3]).toHaveTextContent(/^Open$/);
    expect(current[4]).toHaveTextContent(/^Weekend days and the capital amount$/);

    const superseded = cellsAt(rows, 2);
    expect(superseded[1]).toHaveTextContent(/^Superseded$/);
    expect(superseded[3]).toHaveTextContent(/^Thu, 31 Dec 2026$/);
  });
});
