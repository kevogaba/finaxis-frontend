import { describe, expect, it } from 'vitest';
import {
  authorityLimitFormSchema,
  authorityLimitProposalSchema,
  proposalBody,
  type AuthorityLimitFormValues,
} from './authority-limit-form-rules';

const ROLE = '09000000-0000-4000-8000-000000000007';
const USER = '09000000-0000-4000-8000-000000000004';
const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';

const roleLimit: AuthorityLimitFormValues = {
  subjectType: 'ROLE',
  roleId: ROLE,
  userId: '',
  operationClass: 'JOURNAL_APPROVE',
  maxAmount: '250000',
  effectiveFrom: '2026-10-01',
  effectiveTo: '',
};

const userLimit: AuthorityLimitFormValues = {
  ...roleLimit,
  subjectType: 'USER',
  roleId: '',
  userId: USER,
  operationClass: 'JOURNAL_REVERSE',
  effectiveTo: '2026-12-31',
};

function issuesOf(values: Partial<AuthorityLimitFormValues>): string[] {
  const result = authorityLimitFormSchema.safeParse({ ...roleLimit, ...values });
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
}

describe('authority limit form', () => {
  it('accepts a role limit with an open end and a person limit with a closed one', () => {
    expect(authorityLimitFormSchema.safeParse(roleLimit).success).toBe(true);
    expect(authorityLimitFormSchema.safeParse(userLimit).success).toBe(true);
  });

  it('names the subject its type requires, and only that one', () => {
    expect(issuesOf({ roleId: '' })).toEqual(['roleId']);
    expect(issuesOf({ subjectType: 'USER', roleId: ROLE, userId: '' })).toEqual(['userId']);
    expect(issuesOf({ subjectType: 'USER', roleId: '', userId: USER })).toEqual([]);
  });

  it.each(['', '-1', '1.0000001', '1.', 'abc', '1e3', '1'.repeat(18)])(
    'refuses the amount %j',
    (maxAmount) => {
      expect(issuesOf({ maxAmount })).toEqual(['maxAmount']);
    },
  );

  it.each(['0', '100', '12.5', '250000.000001', '9'.repeat(17)])(
    'accepts the amount %j (up to 17 digits and 6 decimals)',
    (maxAmount) => {
      expect(issuesOf({ maxAmount })).toEqual([]);
    },
  );

  it('requires a start date, and an end no earlier than the start', () => {
    expect(issuesOf({ effectiveFrom: '' })).toEqual(['effectiveFrom']);
    expect(issuesOf({ effectiveTo: '2026-09-30' })).toEqual(['effectiveTo']);
    expect(issuesOf({ effectiveTo: '2026-10-01' })).toEqual([]);
  });

  it('builds the wire body in snake_case, with the functional currency and wire dates', () => {
    const parsed = authorityLimitProposalSchema.parse({
      ...userLimit,
      idempotencyKey: KEY,
      currencyCode: 'KES',
    });
    expect(proposalBody(parsed)).toEqual({
      subject_type: 'USER',
      role_id: null,
      user_id: USER,
      operation_class: 'JOURNAL_REVERSE',
      currency_code: 'KES',
      max_amount: '250000',
      effective_from: '01-10-2026',
      effective_to: '31-12-2026',
    });
  });

  it('sends an open end as null and the other subject as null', () => {
    const parsed = authorityLimitProposalSchema.parse({
      ...roleLimit,
      idempotencyKey: KEY,
      currencyCode: 'KES',
    });
    expect(proposalBody(parsed)).toMatchObject({
      subject_type: 'ROLE',
      role_id: ROLE,
      user_id: null,
      effective_to: null,
    });
  });

  it('refuses a proposal whose currency is not a three-letter code, or whose key is not a UUID', () => {
    const base = { ...roleLimit, idempotencyKey: KEY, currencyCode: 'KES' };
    expect(authorityLimitProposalSchema.safeParse({ ...base, currencyCode: 'kes' }).success).toBe(
      false,
    );
    expect(authorityLimitProposalSchema.safeParse({ ...base, idempotencyKey: 'x' }).success).toBe(
      false,
    );
  });
});
