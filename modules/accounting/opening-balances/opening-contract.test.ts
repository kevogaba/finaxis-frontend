import { describe, expect, it } from 'vitest';
import { openingBatchSchema, openingLineSchema, openingReadinessSchema } from './opening-contract';
import { BATCH_ID, CASH, MAKER } from './opening-fixtures';

const WIRE = {
  id: BATCH_ID,
  opening_date: '31-08-2026',
  description: null,
  functional_currency_code: 'KES',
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
  row_version: 0,
  total_debit: '1500.250000',
  total_credit: '0',
  line_count: 1,
  journals: null,
};

describe('opening balance contract', () => {
  it('reads a batch, dropping only stored zeros', () => {
    expect(openingBatchSchema.parse(WIRE)).toMatchObject({
      openingDate: '31-08-2026',
      totalDebit: '1500.25',
      lineCount: 1,
      rowVersion: 0,
    });
  });

  it('reads the null totals every route but the record sends', () => {
    const batch = openingBatchSchema.parse({
      ...WIRE,
      total_debit: null,
      total_credit: null,
      line_count: null,
    });
    expect([batch.totalDebit, batch.totalCredit, batch.lineCount]).toEqual([null, null, null]);
  });

  it('refuses a body with a field missing', () => {
    const { row_version: _dropped, ...rest } = WIRE;
    expect(openingBatchSchema.safeParse(rest).success).toBe(false);
  });

  it('reads what stands in the way, without the platform sentences', () => {
    expect(
      openingReadinessSchema.parse({
        ready: false,
        problems: [
          { code: 'accounting.fiscal_period_closed', detail: 'Internal words.', line_number: null },
          { code: 'account_unknown', detail: 'Internal words.', line_number: 3 },
        ],
      }),
    ).toEqual([
      { code: 'accounting.fiscal_period_closed', lineNumber: null },
      { code: 'account_unknown', lineNumber: 3 },
    ]);
  });

  it('reads a foreign line with its amount and rate as text', () => {
    const line = openingLineSchema.parse({
      line_number: 1,
      branch_id: null,
      account_id: CASH,
      account_code: '1010',
      account_name: 'Cash',
      currency: 'USD',
      side: 'DEBIT',
      amount: '12345678901234567.890000',
      exchange_rate: '129.5000000000',
      functional_amount: '6.480000',
      subledger_item_count: null,
    });
    expect(line).toMatchObject({ amount: '12345678901234567.89', exchangeRate: '129.5' });
  });
});
