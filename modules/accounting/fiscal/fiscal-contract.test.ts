import { describe, expect, it } from 'vitest';
import {
  closeEvidenceSchema,
  closeReadinessSchema,
  closeRequestPageSchema,
  closeRequestSchema,
  fiscalPeriodPageSchema,
  fiscalPeriodSchema,
  fiscalYearPageSchema,
  fiscalYearSchema,
} from './fiscal-contract';

const YEAR_ID = '0d000000-0000-4000-8000-000000000001';
const PERIOD_ID = '0d000000-0000-4000-8000-000000000002';
const REQUEST_ID = '0d000000-0000-4000-8000-000000000003';
const USER_ID = '0e000000-0000-4000-8000-000000000001';
const OTHER_ID = '0e000000-0000-4000-8000-000000000002';

const wireYear = {
  id: YEAR_ID,
  code: 'FY2027',
  name: 'Financial year 2027',
  start_date: '01-01-2027',
  end_date: '31-12-2027',
  status: {
    period_count: 12,
    covered_days: 365,
    year_days: 365,
    fully_divided: true,
    closed: false,
    locked: false,
    periods_by_status: { FUTURE: 0, OPEN: 1, CLOSED: 10, LOCKED: 1 },
  },
};

const wirePeriod = {
  id: PERIOD_ID,
  fiscal_year_id: YEAR_ID,
  number: 3,
  name: 'March 2027',
  start_date: '01-03-2027',
  end_date: '31-03-2027',
  status: 'OPEN',
  closed_by: { id: '5a5a5a5a-0000-4000-8000-000000000001', display_name: 'Amina Otieno' },
};

const wireRequest = {
  id: REQUEST_ID,
  fiscal_period_id: PERIOD_ID,
  status: 'PENDING',
  close_before_period_end: false,
  request_reason: 'Month end close',
  requested_by: USER_ID,
  requested_at: '2027-04-02T09:15:00+03:00',
  decided_by: null,
  decided_at: null,
  decision_reason: null,
  row_version: 1,
};

describe('closeReadinessSchema', () => {
  it('keeps the code of each problem, and never its wording', () => {
    expect(
      closeReadinessSchema.parse({
        ready: false,
        problems: [{ code: 'accounting.fiscal_period_not_ended', detail: 'Backend words.' }],
      }),
    ).toEqual(['accounting.fiscal_period_not_ended']);
  });
});

describe('fiscal calendar contract (C.3)', () => {
  it('parses a full FiscalYearResponse and keeps periods_by_status keys as enum names', () => {
    expect(fiscalYearSchema.parse(wireYear)).toEqual({
      id: YEAR_ID,
      code: 'FY2027',
      name: 'Financial year 2027',
      startDate: '01-01-2027',
      endDate: '31-12-2027',
      status: {
        periodCount: 12,
        coveredDays: 365,
        yearDays: 365,
        fullyDivided: true,
        closed: false,
        locked: false,
        periodsByStatus: { FUTURE: 0, OPEN: 1, CLOSED: 10, LOCKED: 1 },
      },
    });
  });

  it('parses a page of years with its page metadata', () => {
    const page = fiscalYearPageSchema.parse({
      items: [wireYear],
      page: {
        number: 0,
        size: 20,
        total_items: 1,
        total_pages: 1,
        has_next: false,
        has_previous: false,
      },
    });
    expect(page.items).toHaveLength(1);
    expect(page.page).toMatchObject({ totalItems: 1, hasNext: false });
  });

  it('parses a FiscalPeriodResponse and tolerates an unknown status', () => {
    expect(fiscalPeriodSchema.parse(wirePeriod)).toEqual({
      id: PERIOD_ID,
      fiscalYearId: YEAR_ID,
      number: 3,
      name: 'March 2027',
      startDate: '01-03-2027',
      endDate: '31-03-2027',
      status: 'OPEN',
      closedBy: { id: '5a5a5a5a-0000-4000-8000-000000000001', displayName: 'Amina Otieno' },
    });
    expect(fiscalPeriodSchema.parse({ ...wirePeriod, status: 'FROZEN' }).status).toBe('FROZEN');
    expect(fiscalPeriodPageSchema).toBeDefined();
  });

  it('keeps dd-MM-yyyy dates as wire strings and rejects an ISO date', () => {
    expect(fiscalPeriodSchema.parse(wirePeriod).startDate).toBe('01-03-2027');
    expect(() => fiscalPeriodSchema.parse({ ...wirePeriod, start_date: '2026-01-31' })).toThrow();
  });

  it('parses close evidence with totals above 2^53 as exact strings', () => {
    expect(
      closeEvidenceSchema.parse({
        period_start: '01-03-2027',
        period_end: '31-03-2027',
        business_date: '07-09-2026',
        debit_total: '98765432109876543.210000',
        credit_total: '98765432109876543.210000',
        accounts_moved: 4,
        period_end_overridden: false,
        accounts_revalued: 0,
      }),
    ).toEqual({
      periodStart: '01-03-2027',
      periodEnd: '31-03-2027',
      businessDate: '07-09-2026',
      debitTotal: '98765432109876543.210000',
      creditTotal: '98765432109876543.210000',
      accountsMoved: 4,
      periodEndOverridden: false,
      accountsRevalued: 0,
    });
  });

  it('parses a close request with requested_at at +03:00 and null decided_*', () => {
    expect(closeRequestSchema.parse(wireRequest)).toEqual({
      id: REQUEST_ID,
      fiscalPeriodId: PERIOD_ID,
      status: 'PENDING',
      closeBeforePeriodEnd: false,
      requestReason: 'Month end close',
      requestedBy: USER_ID,
      requestedAt: '2027-04-02T09:15:00+03:00',
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      rowVersion: 1,
    });
  });

  it('parses a decided close request and a page of requests', () => {
    const decided = closeRequestSchema.parse({
      ...wireRequest,
      status: 'REJECTED',
      decided_by: OTHER_ID,
      decided_at: '2027-04-03T08:00:00Z',
      decision_reason: 'Accruals missing',
      row_version: 2,
    });
    expect(decided).toMatchObject({
      status: 'REJECTED',
      decidedBy: OTHER_ID,
      decidedAt: '2027-04-03T08:00:00Z',
      decisionReason: 'Accruals missing',
    });
    const page = closeRequestPageSchema.parse({
      items: [wireRequest],
      page: {
        number: 0,
        size: 10,
        total_items: 1,
        total_pages: 1,
        has_next: false,
        has_previous: false,
      },
    });
    expect(page.items[0]?.id).toBe(REQUEST_ID);
  });

  it('rejects a close request without requested_by', () => {
    const { requested_by: _requestedBy, ...withoutRequester } = wireRequest;
    expect(() => closeRequestSchema.parse(withoutRequester)).toThrow();
  });
});

describe('closeReadinessSchema', () => {
  it('keeps the code of each problem, and never its wording', () => {
    expect(
      closeReadinessSchema.parse({
        ready: false,
        problems: [{ code: 'accounting.fiscal_period_not_ended', detail: 'Backend words.' }],
      }),
    ).toEqual(['accounting.fiscal_period_not_ended']);
  });
});
