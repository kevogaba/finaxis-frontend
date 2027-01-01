import { describe, expect, it } from 'vitest';
import { userListApiPath } from '../users/user-query';
import {
  ACT_LABELS,
  PICKER_PEOPLE_QUERY,
  SUBJECT_TYPE_LABELS,
  endLabel,
  formatLimitAmount,
  subjectLabel,
} from './authority-limit-rules';

describe('authority limit rules', () => {
  it('reads the people picker by display name, ascending, so namesakes sit together', () => {
    // The platform lists newest first by default; the picker must not inherit that order.
    expect(userListApiPath(PICKER_PEOPLE_QUERY)).toBe(
      '/api/v1/tenant/users?membership_status=ACTIVE&sort_by=displayName&sort_dir=ASC&page=0&size=100',
    );
  });

  it('names each act and subject type for people, not by wire code', () => {
    expect(ACT_LABELS).toEqual({
      JOURNAL_APPROVE: 'Approve journals',
      JOURNAL_REVERSE: 'Reverse journals',
      CASH_TRANSFER: 'Approve cash between tills, vaults and banks',
      TELLER_RECEIPT: 'Take cash at a till',
      TELLER_PAYOUT: 'Pay cash at a till',
      LOAN_APPROVE: 'Approve loans',
      LOAN_WAIVE: 'Waive part of a loan',
    });
    expect(SUBJECT_TYPE_LABELS).toEqual({ ROLE: 'Role', USER: 'User' });
  });

  it('formats a stored six-decimal amount in its currency with the minor unit only', () => {
    expect(formatLimitAmount('250000.000000', 'KES')).toContain('250,000.00');
    expect(formatLimitAmount('250000.000000', 'KES')).toContain('KES');
    expect(formatLimitAmount('1000000.500000', 'KES')).toContain('1,000,000.50');
  });

  it('keeps a fraction the currency has beyond its minor unit rather than rounding it', () => {
    expect(formatLimitAmount('12.345600', 'KES')).toContain('12.3456');
  });

  it('shows an open-ended window as Open and a closed one as its last day', () => {
    expect(endLabel(null)).toBe('Open');
    expect(endLabel('31-12-2026')).toBe('31 Dec 2026');
  });

  it('shows a resolved name, and falls back to the id when the name could not be read', () => {
    expect(subjectLabel('Tenant admin', '0195f2a0-2222-7000-8000-000000000002')).toBe(
      'Tenant admin',
    );
    expect(subjectLabel(null, '0195f2a0-2222-7000-8000-000000000002')).toBe(
      '0195f2a0-2222-7000-8000-000000000002',
    );
  });
});
