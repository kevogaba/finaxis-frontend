import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_CLASSES,
  ACCOUNT_USAGES,
  CONTROL_SUBLEDGER_KINDS,
  DESIGNATIONS,
  GL_ACCOUNT_STATUSES,
  labelFor,
  NORMAL_BALANCES,
  statusTone,
} from './reference-data';

const values = (table: readonly { value: string }[]) => table.map((entry) => entry.value);

describe('accounting reference data (contract B.4)', () => {
  it('pins each table to the backend enum values, in the contract order', () => {
    expect(values(ACCOUNT_CLASSES)).toEqual(['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE']);
    expect(values(ACCOUNT_USAGES)).toEqual(['HEADER', 'POSTABLE']);
    expect(values(GL_ACCOUNT_STATUSES)).toEqual([
      'DRAFT',
      'PENDING_APPROVAL',
      'ACTIVE',
      'INACTIVE',
      'CANCELLED',
    ]);
    expect(values(NORMAL_BALANCES)).toEqual(['DEBIT', 'CREDIT']);
    expect(values(DESIGNATIONS)).toEqual(['FX_ROUNDING', 'FX_REVALUATION']);
    expect(values(CONTROL_SUBLEDGER_KINDS)).toEqual([
      'SAVINGS_DEPOSITS',
      'SHARE_CAPITAL',
      'LOAN_PRINCIPAL',
      'ACCRUED_INTEREST_RECEIVABLE',
      'ACCRUED_INTEREST_PAYABLE',
      'TELLER_CASH',
      'SUSPENSE',
    ]);
  });

  it('labels each value in plain words', () => {
    expect(labelFor(ACCOUNT_USAGES, 'HEADER')).toBe('Header');
    expect(labelFor(ACCOUNT_USAGES, 'POSTABLE')).toBe('Postable');
    expect(labelFor(DESIGNATIONS, 'FX_ROUNDING')).toBe('FX rounding');
    expect(labelFor(DESIGNATIONS, 'FX_REVALUATION')).toBe('FX revaluation');
    expect(labelFor(GL_ACCOUNT_STATUSES, 'PENDING_APPROVAL')).toBe('Pending approval');
    expect(labelFor(CONTROL_SUBLEDGER_KINDS, 'ACCRUED_INTEREST_RECEIVABLE')).toBe(
      'Accrued interest receivable',
    );
  });

  it('shows an unknown value as Unknown (VALUE) rather than hiding it', () => {
    expect(labelFor(ACCOUNT_CLASSES, 'REVENUE')).toBe('Unknown (REVENUE)');
    expect(labelFor(DESIGNATIONS, '')).toBe('Unknown ()');
  });

  it('tones each account status with the StatusChip tone names', () => {
    expect(statusTone('ACTIVE')).toBe('success');
    expect(statusTone('DRAFT')).toBe('warning');
    expect(statusTone('PENDING_APPROVAL')).toBe('warning');
    expect(statusTone('INACTIVE')).toBe('default');
    expect(statusTone('CANCELLED')).toBe('default');
    expect(statusTone('SOMETHING_NEW')).toBe('default');
  });
});
