/** Wire bodies of the two classified statements, for the unit tests. */

const BRANCHLESS = {
  functional_currency_code: 'KES',
  branch_id: null,
  pack_version_id: '0196c8a2-7d2f-7b1e-8a55-000000000900',
  language_code: 'en',
};
const DATES = {
  fiscal_period_id: null,
  from_date: '01-01-2027',
  to_date: '07-09-2027',
  covers_from: '01-01-2027',
  books_opened_on: null,
};

export function cashFlowFiguresWire(overrides: Record<string, unknown> = {}) {
  return {
    ...DATES,
    opening_cash: '1000.000000',
    net_income: '500.000000',
    opened_earnings: '0',
    net_surplus: '500.000000',
    unrealised_exchange_differences: '-20.000000',
    operating: {
      lines: [{ line_code: 'CF_LOANS', label: 'Change in member loans', amount: '-300.000000' }],
      total: '180.000000',
    },
    investing: {
      lines: [{ line_code: 'CF_ASSETS', label: 'Purchase of equipment', amount: '-50.000000' }],
      total: '-50.000000',
    },
    financing: { lines: [], total: '0' },
    exchange_effect_on_cash: '20.000000',
    net_change_in_cash: '150.000000',
    closing_cash: '1150.000000',
    ...overrides,
  };
}

export function cashFlowWire(overrides: Record<string, unknown> = {}) {
  return { ...BRANCHLESS, ...cashFlowFiguresWire(), comparative: null, ...overrides };
}

const rows = (opening: string, surplus: string, closing: string) => ({
  opening,
  surplus,
  year_end_close: '0',
  appropriation: '0',
  other_movements: '0',
  closing,
});

export function equityFiguresWire(overrides: Record<string, unknown> = {}) {
  return {
    ...DATES,
    components: [
      {
        line_code: 'EQ_SHARES',
        label: 'Member share capital',
        rows: rows('700.000000', '0', '700.000000'),
      },
    ],
    unclosed_earnings: rows('0', '500.000000', '500.000000'),
    total: rows('700.000000', '500.000000', '1200.000000'),
    ...overrides,
  };
}

export function equityWire(overrides: Record<string, unknown> = {}) {
  return { ...BRANCHLESS, ...equityFiguresWire(), comparative: null, ...overrides };
}
