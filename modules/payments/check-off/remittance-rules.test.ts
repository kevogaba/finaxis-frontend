import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import type { Remittance } from './remittance-contract';
import { parseRemittanceLineQuery, remittanceLinesApi } from './remittance-query';
import {
  explainRemittanceFinding,
  importsRemittances,
  remittanceActs,
  remittanceFigures,
} from './remittance-rules';

const holding = (...permissions: string[]): PermissionHolder => ({
  permissions,
  tenantPermissions: permissions,
  branchPermissions: {},
});
const officer = holding(
  ...['checkoff.view', 'checkoff.prepare', 'settlement_account.view', 'receipt.view'],
);
const approver = holding('checkoff.view', 'checkoff.approve');
const file = (over: Partial<Remittance> = {}): Remittance => ({
  ...{ id: 'f1', cycleId: 'c1', status: 'READ', currencyCode: 'KES', findings: [] },
  ...{ lineCount: 3, amount: '5300', receiptId: null, unpaidCount: 0, unpaidAmount: '0' },
  ...{ submittedBy: null, submittedAt: null, decidedBy: null, decidedAt: null, reason: null },
  ...{
    selfApproved: false,
    creditedAt: null,
    uploadedBy: 'u1',
    uploadedAt: '2026-09-07T07:00:00Z',
  },
  ...over,
});

describe('importsRemittances', () => {
  it('takes one file at a time, once the month has a list', () => {
    const month = { status: 'SCHEDULED' as const };
    expect(importsRemittances(month, undefined, officer)).toBe(true);
    expect(importsRemittances(month, file(), officer)).toBe(false);
    expect(importsRemittances(month, file({ status: 'REJECTED' }), officer)).toBe(true);
    expect(importsRemittances({ status: 'OPEN' }, undefined, officer)).toBe(false);
    expect(importsRemittances({ status: 'CLOSED' }, undefined, officer)).toBe(false);
    expect(importsRemittances(month, undefined, approver)).toBe(false);
  });
});

describe('remittanceActs', () => {
  const acts = (
    over: Partial<Remittance>,
    holder: PermissionHolder,
    secondPerson: 'on' | 'off' = 'on',
  ) => remittanceActs(file(over), 'me', holder, secondPerson).acts;

  it('joins a file that was read, where the person sees receipts', () => {
    expect(acts({}, officer)).toEqual(['join', 'withdraw']);
    expect(
      acts({}, holding('checkoff.view', 'checkoff.prepare', 'settlement_account.view')),
    ).toEqual(['withdraw']);
    expect(acts({}, approver)).toEqual([]);
  });

  it('leaves who stays unpaid to somebody else', () => {
    const both = holding(...officer.permissions, 'checkoff.approve');
    expect(acts({ status: 'PENDING', submittedBy: 'other' }, approver)).toEqual([
      'approve',
      'reject',
    ]);
    expect(acts({ status: 'PENDING', submittedBy: 'me' }, both)).toEqual(['withdraw']);
    expect(acts({ status: 'PENDING', submittedBy: 'me' }, both, 'off')).toContain('approve');
  });

  it('goes on crediting, and does nothing with a finished file', () => {
    expect(acts({ status: 'APPROVED' }, officer)).toEqual(['resume']);
    expect(acts({ status: 'CREDITED' }, officer)).toEqual([]);
  });
});

it('says what the employer paid and how far the crediting is', () => {
  expect(remittanceFigures(file(), { toCredit: 3, credited: 0 })).toHaveLength(1);
  const figures = remittanceFigures(
    file({ status: 'APPROVED', receiptId: 'r1', unpaidAmount: '500', unpaidCount: 1 }),
    { toCredit: 3, credited: 2 },
  );
  expect(figures.map(({ amount, caption }) => [amount, caption])).toEqual([
    ['KES\u00a05,300.00', '3 lines'],
    ['KES\u00a04,800.00', '2 of 3 people credited'],
    ['KES\u00a0500.00', '1 person'],
  ]);
});

it('explains every finding, also one it does not know', () => {
  expect(explainRemittanceFinding('AMOUNT_INVALID')[0]).toBe('The amount can’t be read');
  expect(explainRemittanceFinding('SOMETHING_NEW')[0]).not.toBe('');
});

it('asks for the lines the address names, and drops what is no result', () => {
  const api = (search: string) =>
    remittanceLinesApi('f1', parseRemittanceLineQuery(new URLSearchParams(search)));
  expect(api('result=SHORT&unpaid=true')).toContain('variance=SHORT&unpaid=true');
  expect(api('result=nobody')).not.toContain('variance');
});
