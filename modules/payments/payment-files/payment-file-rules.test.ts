import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { channelOf, countOfPayouts, paymentFileActs, preparesFiles } from './payment-file-rules';

const ME = 'me';
const OTHER = 'other';
const holds = (...codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
  branchPermissions: {},
});
const BOTH = holds('payout.view', 'payout.prepare', 'payout.approve');
const VIEW = holds('payout.view');
const PROGRESS = { waiting: 0, sent: 2, paid: 0, failed: 0 };
const acts = (
  status: Parameters<typeof paymentFileActs>[0]['status'],
  {
    by = OTHER,
    holder = BOTH,
    secondPerson = 'on',
    progress = PROGRESS,
  }: {
    by?: string;
    holder?: typeof BOTH;
    secondPerson?: Parameters<typeof paymentFileActs>[3];
    progress?: Parameters<typeof paymentFileActs>[4];
  } = {},
) => paymentFileActs({ status, proposedBy: by }, ME, holder, secondPerson, progress);

describe('what can be done to a payment file', () => {
  it('is decided by somebody other than who made it', () => {
    expect(acts('PENDING').acts).toEqual(['approve', 'reject']);
    expect(acts('PENDING', { by: ME }).acts).toEqual(['withdraw']);
    expect(acts('PENDING', { by: ME, secondPerson: 'off' }).acts).toContain('approve');
  });

  it('is made once every payout is booked, and one of them still goes out', () => {
    const waiting = acts('APPROVED', { progress: { ...PROGRESS, waiting: 1 } });
    expect(waiting.acts).toEqual([]);
    expect(waiting.note).toMatch(/being booked/);
    expect(acts('APPROVED').acts).toEqual(['make']);
    expect(acts('APPROVED', { progress: { ...PROGRESS, sent: 0, failed: 2 } }).acts).toEqual([]);
    expect(acts('APPROVED', { progress: null })).toEqual({ acts: [] });
  });

  it('is settled once made, and then stands', () => {
    expect(acts('EXPORTED').acts).toEqual(['settle']);
    for (const status of ['SETTLED', 'REJECTED', 'WITHDRAWN'] as const) {
      expect(acts(status)).toEqual({ acts: [] });
    }
  });

  it('is nothing for who only reads', () => {
    for (const status of ['PENDING', 'APPROVED', 'EXPORTED'] as const) {
      expect(acts(status, { holder: VIEW }).acts).toEqual([]);
    }
  });
});

it('is prepared by who may for every branch', () => {
  expect(preparesFiles(BOTH)).toBe(true);
  expect(
    preparesFiles({
      permissions: ['payout.view', 'payout.prepare'],
      tenantPermissions: [],
      branchPermissions: { b1: ['payout.view', 'payout.prepare'] },
    }),
  ).toBe(false);
});

it('pays by the kind of its account', () => {
  expect(channelOf('BANK')).toBe('BANK');
  expect(channelOf('MOBILE_MONEY_FLOAT')).toBe('MOBILE_MONEY');
  expect(channelOf('CHEQUE_CLEARING')).toBeNull();
});

it('counts its payouts in words', () => {
  expect(countOfPayouts(1)).toBe('1 payout');
  expect(countOfPayouts(1200)).toBe('1,200 payouts');
});
