import { describe, expect, it } from 'vitest';
import {
  businessCalendarClosurePageSchema,
  businessCalendarClosureSchema,
  marketHolidayPageSchema,
} from './business-calendar-contract';

const CLOSURE_ID = '6f1d2c3a-1111-4222-8333-444455556666';
const BRANCH_ID = '7a1d2c3a-1111-4222-8333-444455556666';
const USER_ID = '8a1d2c3a-1111-4222-8333-444455556666';

const wireClosure = {
  id: CLOSURE_ID,
  branch_id: BRANCH_ID,
  closure_date: '24-12-2098',
  reason: 'Staff training day',
  status: 'PENDING',
  proposed_by: USER_ID,
  proposed_at: '2098-12-01T09:00:00Z',
  decided_by: null,
  decided_at: null,
  decision_reason: null,
  cancelled_by: null,
  cancelled_at: null,
  cancellation_reason: null,
};

describe('businessCalendarClosureSchema', () => {
  it('reads a closure from its snake_case wire shape into camelCase', () => {
    expect(businessCalendarClosureSchema.parse(wireClosure)).toEqual({
      id: CLOSURE_ID,
      branchId: BRANCH_ID,
      closureDate: '24-12-2098',
      reason: 'Staff training day',
      status: 'PENDING',
      proposedBy: USER_ID,
      proposedAt: '2098-12-01T09:00:00Z',
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      cancelledBy: null,
      cancelledAt: null,
      cancellationReason: null,
    });
  });

  it('accepts a whole-institution closure with a null branch', () => {
    const parsed = businessCalendarClosureSchema.parse({ ...wireClosure, branch_id: null });
    expect(parsed.branchId).toBeNull();
  });

  it('refuses a status outside the platform set', () => {
    expect(() =>
      businessCalendarClosureSchema.parse({ ...wireClosure, status: 'DRAFT' }),
    ).toThrow();
  });

  it('refuses a closure date that is not dd-MM-yyyy', () => {
    expect(() =>
      businessCalendarClosureSchema.parse({ ...wireClosure, closure_date: '2098-12-24' }),
    ).toThrow();
  });
});

describe('business calendar page schemas', () => {
  it('reads a closure page and a holiday page with their metadata', () => {
    const page = {
      number: 0,
      size: 10,
      total_items: 1,
      total_pages: 1,
      has_next: false,
      has_previous: false,
    };
    expect(
      businessCalendarClosurePageSchema.parse({ items: [wireClosure], page }).page.totalItems,
    ).toBe(1);
    const holiday = {
      id: CLOSURE_ID,
      market_code: 'KE',
      holiday_date: '25-12-2098',
      name: 'Christmas Day',
      source_citation: 'Gazette notice 1',
      status: 'ACTIVE',
      created_at: '2098-01-01T00:00:00Z',
      updated_at: '2098-01-01T00:00:00Z',
    };
    const parsed = marketHolidayPageSchema.parse({ items: [holiday], page });
    expect(parsed.items[0]).toEqual({
      id: CLOSURE_ID,
      marketCode: 'KE',
      holidayDate: '25-12-2098',
      name: 'Christmas Day',
      sourceCitation: 'Gazette notice 1',
      status: 'ACTIVE',
    });
  });
});
