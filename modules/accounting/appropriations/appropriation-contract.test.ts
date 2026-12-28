import { describe, expect, it } from 'vitest';
import { appropriationSchema } from './appropriation-contract';
import { appropriationWire, STATUTORY } from './appropriation-fixtures';

describe('appropriationSchema', () => {
  it('maps an appropriation and drops the zeros past the minor unit', () => {
    expect(appropriationSchema.parse(appropriationWire())).toMatchObject({
      yearEndDate: '31-12-2025',
      agmDate: '20-03-2026',
      netSurplus: '5000.00',
      minimumPercent: null,
      limits: { minimumPercent: '20', minimumReserve: '1000.00', retainedEarnings: '9000.00' },
      rowVersion: 3,
      lines: [
        { lineNumber: 1, kind: 'STATUTORY_RESERVE', accountId: STATUTORY, amount: '1000.00' },
        { lineNumber: 2, kind: 'RESERVE_TRANSFER', amount: '500.00' },
      ],
    });
  });

  it('reads a loss, a year outside the calendar, a list row without lines and a value it does not know', () => {
    const read = appropriationSchema.parse(
      appropriationWire({
        net_surplus: '-20.500000',
        fiscal_year_id: null,
        lines: null,
        status: 'NEW',
        surplus_source: 'X',
      }),
    );
    expect(read).toMatchObject({
      netSurplus: '-20.50',
      fiscalYearId: null,
      lines: null,
      status: 'NEW',
    });
  });
});
