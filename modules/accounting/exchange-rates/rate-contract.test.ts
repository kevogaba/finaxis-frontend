import { describe, expect, it } from 'vitest';
import { exchangeRatePageSchema, exchangeRateSchema } from './rate-contract';

const WIRE = {
  id: 'ea000000-0000-4000-8000-000000000001',
  currency_code: 'USD',
  functional_currency_code: 'KES',
  rate_type: 'DAILY',
  rate_date: '04-09-2026',
  rate: '129.5000000000',
  source: 'MANUAL',
  status: 'APPROVED',
  proposed_by: 'd1000000-0000-4000-8000-000000000001',
  proposed_at: '2026-09-04T06:00:00Z',
  decided_by: 'd1000000-0000-4000-8000-000000000002',
  decided_at: '2026-09-04T07:00:00Z',
  decision_reason: null,
  superseded_by_rate_id: null,
  revoked_by: null,
  revoked_at: null,
  revocation_reason: null,
  row_version: 1,
};

describe('exchangeRateSchema', () => {
  it('reads the wire shape in camelCase and keeps the rate as the string sent', () => {
    expect(exchangeRateSchema.parse(WIRE)).toEqual({
      id: WIRE.id,
      currencyCode: 'USD',
      functionalCurrencyCode: 'KES',
      rateType: 'DAILY',
      rateDate: '04-09-2026',
      rate: '129.5000000000',
      status: 'APPROVED',
      proposedBy: WIRE.proposed_by,
      proposedAt: WIRE.proposed_at,
      decidedBy: WIRE.decided_by,
      decidedAt: WIRE.decided_at,
      decisionReason: null,
      supersededByRateId: null,
      revokedBy: null,
      revokedAt: null,
      revocationReason: null,
    });
  });

  it('accepts a status or type the platform adds later', () => {
    const parsed = exchangeRateSchema.parse({ ...WIRE, status: 'EXPIRED', rate_type: 'MONTHLY' });
    expect(parsed).toMatchObject({ status: 'EXPIRED', rateType: 'MONTHLY' });
  });

  it.each([
    ['a number for the rate', { rate: 129.5 }],
    ['a negative rate', { rate: '-1.0' }],
    ['an ISO date', { rate_date: '2026-09-04' }],
    ['a missing decided_by', { decided_by: undefined }],
  ])('refuses %s', (_name, change) => {
    expect(exchangeRateSchema.safeParse({ ...WIRE, ...change }).success).toBe(false);
  });

  it('reads a page', () => {
    const page = exchangeRatePageSchema.parse({
      items: [WIRE],
      page: {
        number: 0,
        size: 10,
        total_items: 1,
        total_pages: 1,
        has_next: false,
        has_previous: false,
      },
    });
    expect(page.items[0]?.currencyCode).toBe('USD');
    expect(page.page.totalItems).toBe(1);
  });
});
