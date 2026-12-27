import { describe, expect, it } from 'vitest';
import { toleranceSchema } from './tolerance-contract';

const WIRE = {
  id: 'eb000000-0000-4000-8000-000000000001',
  currency_code: null,
  band_bps: 50,
  max_rate_age_days: 3,
  status: 'PENDING',
  proposed_by: 'd1000000-0000-4000-8000-000000000001',
  proposed_at: '2026-09-07T05:00:00Z',
  decided_by: null,
  decided_at: null,
  decision_reason: null,
  retired_by: null,
  retired_at: null,
  retirement_reason: null,
  row_version: 0,
};

describe('toleranceSchema', () => {
  it('reads the default tolerance, whose currency is null', () => {
    expect(toleranceSchema.parse(WIRE)).toMatchObject({
      currencyCode: null,
      bandBps: 50,
      maxRateAgeDays: 3,
      retiredBy: null,
    });
  });

  it('keeps a status it does not know, and refuses a fractional band or a missing currency', () => {
    expect(toleranceSchema.parse({ ...WIRE, status: 'PAUSED' }).status).toBe('PAUSED');
    expect(toleranceSchema.safeParse({ ...WIRE, band_bps: 0.5 }).success).toBe(false);
    expect(toleranceSchema.safeParse({ ...WIRE, currency_code: undefined }).success).toBe(false);
  });
});
