import { describe, expect, it } from 'vitest';
import {
  createdRunSchema,
  revaluationPreviewSchema,
  revaluationRunDetailSchema,
} from './revaluation-contract';

const RUN_ID = 'eb000000-0000-4000-8000-000000000001';
const LINE = {
  account_id: 'e4000000-0000-4000-8000-000000000010',
  account_code: '1000-3.2',
  account_name: 'Bank, US dollars',
  branch_id: null,
  currency_code: 'USD',
  foreign_balance: '1000.000000',
  functional_balance: '129500.000000',
  closing_rate: null,
  target_functional: null,
  adjustment_functional: null,
  journal_entry_id: null,
};
const RUN = {
  id: RUN_ID,
  fiscal_period_id: '22222222-2222-4222-8222-222222222222',
  run_number: 1,
  revaluation_date: '31-08-2026',
  functional_currency_code: 'KES',
  lines_considered: 21,
  lines_adjusted: 1,
  journals_posted: 1,
  created_at: '2026-09-07T06:00:00Z',
  created_by: 'd1000000-0000-4000-8000-000000000001',
};

describe('revaluation contract', () => {
  it('reads a preview whose currency has no closing rate', () => {
    const preview = revaluationPreviewSchema.parse({
      fiscal_period_id: RUN.fiscal_period_id,
      revaluation_date: '31-08-2026',
      functional_currency_code: 'KES',
      applicable: true,
      missing_rate_currencies: ['USD'],
      lines_considered: 1,
      lines_adjusted: 0,
      lines: [LINE],
    });
    expect(preview.missingRateCurrencies).toEqual(['USD']);
    expect(preview.lines[0]?.adjustmentFunctional).toBeNull();
  });

  it("turns the detail's flat paging into a page", () => {
    const detail = (page: number, size: number, total: number) =>
      revaluationRunDetailSchema.parse({
        run: RUN,
        lines: [],
        page,
        page_size: size,
        total_lines: total,
      }).page;
    expect(detail(1, 10, 21)).toEqual({
      number: 1,
      size: 10,
      totalItems: 21,
      totalPages: 3,
      hasNext: true,
      hasPrevious: true,
    });
    expect(detail(2, 10, 21).hasNext).toBe(false);
    // What the run itself answers when nothing was considered.
    expect(detail(0, 0, 0)).toMatchObject({ totalPages: 0, hasNext: false });
  });

  it("reads only the new run's id from the run's answer", () => {
    expect(createdRunSchema.parse({ run: RUN, lines: 'ignored' })).toEqual({ run: { id: RUN_ID } });
  });
});
