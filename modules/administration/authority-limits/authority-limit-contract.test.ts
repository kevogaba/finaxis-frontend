import { describe, expect, it } from 'vitest';
import { authorityLimitPageSchema, authorityLimitSchema } from './authority-limit-contract';

const ROLE_LIMIT = {
  id: '0195f2a0-1111-7000-8000-000000000001',
  subject_type: 'ROLE',
  role_id: '0195f2a0-2222-7000-8000-000000000002',
  user_id: null,
  operation_class: 'JOURNAL_APPROVE',
  currency_code: 'KES',
  max_amount: '250000.000000',
  effective_from: '01-01-2026',
  effective_to: null,
  status: 'APPROVED',
  proposed_by: '0195f2a0-3333-7000-8000-000000000003',
  proposed_at: '2026-07-02T09:00:00Z',
  decided_by: '0195f2a0-4444-7000-8000-000000000004',
  decided_at: '2026-07-03T09:00:00.250Z',
  decision_reason: null,
  row_version: 2,
};

describe('authority limit contract', () => {
  it('parses a ROLE limit into camelCase, keeping the amount exactly as stored', () => {
    expect(authorityLimitSchema.parse(ROLE_LIMIT)).toEqual({
      id: ROLE_LIMIT.id,
      subjectType: 'ROLE',
      roleId: ROLE_LIMIT.role_id,
      userId: null,
      operationClass: 'JOURNAL_APPROVE',
      currencyCode: 'KES',
      maxAmount: '250000.000000',
      effectiveFrom: '01-01-2026',
      effectiveTo: null,
      status: 'APPROVED',
      proposedBy: ROLE_LIMIT.proposed_by,
      proposedAt: '2026-07-02T09:00:00Z',
      decidedBy: ROLE_LIMIT.decided_by,
      decidedAt: '2026-07-03T09:00:00.250Z',
      decisionReason: null,
      rowVersion: 2,
    });
  });

  it('parses a USER limit that names a user, with an open-ended window', () => {
    const user = {
      ...ROLE_LIMIT,
      subject_type: 'USER',
      role_id: null,
      user_id: '0195f2a0-5555-7000-8000-000000000005',
      operation_class: 'JOURNAL_REVERSE',
      status: 'PENDING',
      decided_by: null,
      decided_at: null,
    };
    expect(authorityLimitSchema.parse(user)).toMatchObject({
      subjectType: 'USER',
      roleId: null,
      userId: user.user_id,
      operationClass: 'JOURNAL_REVERSE',
      status: 'PENDING',
      decidedBy: null,
    });
  });

  it('refuses a subject that names the wrong id for its type', () => {
    expect(() => authorityLimitSchema.parse({ ...ROLE_LIMIT, role_id: null })).toThrow();
    expect(() =>
      authorityLimitSchema.parse({ ...ROLE_LIMIT, user_id: ROLE_LIMIT.proposed_by }),
    ).toThrow();
  });

  it('refuses an unknown status, act or subject type rather than showing it', () => {
    expect(() => authorityLimitSchema.parse({ ...ROLE_LIMIT, status: 'EXPIRED' })).toThrow();
    expect(() =>
      authorityLimitSchema.parse({ ...ROLE_LIMIT, operation_class: 'JOURNAL_POST' }),
    ).toThrow();
    expect(() => authorityLimitSchema.parse({ ...ROLE_LIMIT, subject_type: 'TEAM' })).toThrow();
  });

  it('refuses an amount that is not a plain decimal string', () => {
    expect(() => authorityLimitSchema.parse({ ...ROLE_LIMIT, max_amount: '-1.00' })).toThrow();
    expect(() => authorityLimitSchema.parse({ ...ROLE_LIMIT, max_amount: 250000 })).toThrow();
  });

  it('parses a page with its metadata in camelCase', () => {
    const page = authorityLimitPageSchema.parse({
      items: [ROLE_LIMIT],
      page: {
        number: 0,
        size: 10,
        total_items: 1,
        total_pages: 1,
        has_next: false,
        has_previous: false,
      },
    });
    expect(page.items).toHaveLength(1);
    expect(page.page).toEqual({
      number: 0,
      size: 10,
      totalItems: 1,
      totalPages: 1,
      hasNext: false,
      hasPrevious: false,
    });
  });
});
