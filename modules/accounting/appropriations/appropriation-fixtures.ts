import { appropriationSchema, type Appropriation } from './appropriation-contract';

/** Test data for the surplus appropriation unit tests. */
export const APPROPRIATION_ID = '1d000000-0000-4000-8000-000000000001';
export const MAKER = '0a000000-0000-4000-8000-000000000001';
export const CHECKER = '0a000000-0000-4000-8000-000000000002';
export const THIRD = '0a000000-0000-4000-8000-000000000003';
export const REQUEST_ID = '1e000000-0000-4000-8000-000000000001';
export const STATUTORY = '0c000000-0000-4000-8000-000000000011';
export const WELFARE = '0c000000-0000-4000-8000-000000000012';
export const DIVIDENDS = '0c000000-0000-4000-8000-000000000013';

export function appropriationWire(overrides: Record<string, unknown> = {}) {
  return {
    id: APPROPRIATION_ID,
    year_end_date: '31-12-2025',
    fiscal_year_id: '1f000000-0000-4000-8000-000000000001',
    agm_date: '20-03-2026',
    posting_date: '31-03-2026',
    surplus_source: 'LEDGER',
    net_surplus: '5000.000000',
    functional_currency_code: 'KES',
    minimum_percent: null,
    limits: {
      minimum_percent: '20',
      minimum_reserve: '1000.000000',
      retained_earnings: '9000.000000',
    },
    pack_version_id: null,
    narrative: 'As resolved at the AGM',
    status: 'DRAFT',
    status_reason: null,
    created_by: MAKER,
    submitted_by: null,
    submitted_at: null,
    decided_by: null,
    decided_at: null,
    posting_request_id: null,
    reversed_by: null,
    reversed_at: null,
    reversal_posting_request_id: null,
    row_version: 3,
    lines: [
      {
        line_number: 1,
        kind: 'STATUTORY_RESERVE',
        gl_account_id: STATUTORY,
        account_code: '3100',
        account_name: 'Statutory reserve',
        amount: '1000.000000',
      },
      {
        line_number: 2,
        kind: 'RESERVE_TRANSFER',
        gl_account_id: WELFARE,
        account_code: '3200',
        account_name: 'Welfare reserve',
        amount: '500.000000',
      },
    ],
    journal: null,
    ...overrides,
  };
}

export function appropriation(overrides: Partial<Appropriation> = {}): Appropriation {
  return { ...appropriationSchema.parse(appropriationWire()), ...overrides };
}
