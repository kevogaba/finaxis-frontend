import { describe, expect, it } from 'vitest';
import { bylawVersionSchema } from './bylaw-contract';

const wire = {
  id: '0195f2a0-1111-7000-8000-000000000001',
  version_number: 2,
  status: 'APPROVED',
  effective_from: '01-01-2027',
  effective_to: null,
  parameters: {
    entrance_fee: { amount: '500', currency: 'KES' },
    exit_notice_days: 60,
    dormancy_months: 12,
    allowed_member_types: ['INDIVIDUAL', 'GROUP'],
  },
  proposed_by: '0195f2a0-1111-7000-8000-0000000000aa',
  proposed_at: '2026-12-01T09:00:00Z',
  decided_by: '0195f2a0-1111-7000-8000-0000000000bb',
  decided_at: '2026-12-02T09:00:00Z',
  decision_reason: null,
  row_version: 1,
};

describe('by-law version contract', () => {
  it('reads a version into camelCase, its four values included', () => {
    expect(bylawVersionSchema.parse(wire)).toEqual({
      id: wire.id,
      versionNumber: 2,
      status: 'APPROVED',
      effectiveFrom: '01-01-2027',
      effectiveTo: null,
      parameters: {
        entranceFee: { amount: '500', currency: 'KES' },
        exitNoticeDays: 60,
        dormancyMonths: 12,
        allowedMemberTypes: ['INDIVIDUAL', 'GROUP'],
      },
      legalLimitBreaches: [],
      proposedBy: wire.proposed_by,
      proposedAt: wire.proposed_at,
      decidedBy: wire.decided_by,
      decidedAt: wire.decided_at,
      decisionReason: null,
      rowVersion: 1,
    });
  });

  it.each([
    ['a fee written as a number', { entrance_fee: { amount: 500, currency: 'KES' } }],
    ['a signed fee', { entrance_fee: { amount: '-5', currency: 'KES' } }],
    ['an unknown member type', { allowed_member_types: ['ROBOT'] }],
    ['no member type', { allowed_member_types: [] }],
    ['a fraction of a day', { exit_notice_days: 1.5 }],
    ['a missing value', { dormancy_months: undefined }],
  ])('refuses %s', (_case, change) => {
    const parameters = { ...wire.parameters, ...change };
    expect(bylawVersionSchema.safeParse({ ...wire, parameters }).success).toBe(false);
  });

  it('reads the values the law overrides', () => {
    const breach = {
      parameter: 'exit_notice_days',
      stated: 60,
      legal_limit: 45,
      limit_kind: 'MAXIMUM',
    };
    expect(
      bylawVersionSchema.parse({ ...wire, legal_limit_breaches: [breach] }).legalLimitBreaches,
    ).toEqual([
      { parameter: 'exit_notice_days', stated: 60, legalLimit: 45, limitKind: 'MAXIMUM' },
    ]);
  });

  it('refuses a status it does not know', () => {
    expect(bylawVersionSchema.safeParse({ ...wire, status: 'DRAFT' }).success).toBe(false);
  });
});
