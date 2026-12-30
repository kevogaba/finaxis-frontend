import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import type { Cycle } from './cycle-contract';
import {
  cycleActs,
  downloadsList,
  listFigures,
  monthOf,
  monthProgress,
  openableMonths,
  startsMonths,
} from './cycle-rules';

const holding = (...permissions: string[]): PermissionHolder => ({
  permissions,
  tenantPermissions: permissions,
  branchPermissions: {},
});
const officer = holding(
  'checkoff.view',
  'checkoff.prepare',
  'settlement_account.view',
  'employer.view',
  'business_date.view',
);
const cycle = (over: Partial<Cycle> = {}): Cycle => ({
  id: 'c1',
  employerId: 'e1',
  period: '01-09-2026',
  currencyCode: 'KES',
  status: 'SCHEDULED',
  layoutId: 'l1',
  asOf: '07-09-2026',
  failure: null,
  list: { lineCount: 1906, excludedCount: 2, amount: '5000', madeAt: '2026-09-07T06:21:00Z' },
  openedBy: null,
  openedAt: '2026-09-07T06:20:00Z',
  closedAt: null,
  ...over,
});

describe('months', () => {
  it('are named, and opened for this month and the next', () => {
    expect(monthOf('01-12-2026')).toBe('December 2026');
    expect(openableMonths('2026-12-31')).toEqual([
      { value: '2026-12-01', label: 'December 2026' },
      { value: '2027-01-01', label: 'January 2027' },
    ]);
  });

  it('end on their last day, a leap February too', () => {
    expect(monthProgress('01-02-2028', '2028-02-28')).toEqual({ past: false, ends: false });
    expect(monthProgress('01-02-2028', '2028-02-29')).toEqual({ past: false, ends: true });
    expect(monthProgress('01-02-2028', '2028-03-01')).toEqual({ past: true, ends: true });
  });
});

describe('what a person can do with a month', () => {
  it.each([
    ['OPEN', '2026-09-07', ['make']],
    ['SCHEDULED', '2026-09-07', ['remake']],
    ['SCHEDULED', '2026-09-30', ['remake', 'close']],
    ['SCHEDULED', '2026-10-01', ['close']],
    ['REMITTED', '2026-09-30', ['close']],
    ['BUILDING', '2026-10-01', []],
    ['CLOSED', '2026-10-01', []],
  ] as const)('%s on %s: %j', (status, today, acts) => {
    expect(cycleActs(cycle({ status }), today, officer)).toEqual(acts);
  });

  it('is nothing for a reader, and no list for somebody who can’t read the layouts', () => {
    expect(cycleActs(cycle(), '2026-09-30', holding('checkoff.view'))).toEqual([]);
    const without = holding('checkoff.view', 'checkoff.prepare', 'employer.view');
    expect(cycleActs(cycle(), '2026-09-30', without)).toEqual(['close']);
    expect(startsMonths(without)).toBe(false);
    // The day couldn't be read.
    expect(cycleActs(cycle(), '9999-12-31', officer)).toEqual([]);
    expect(startsMonths(officer)).toBe(true);
    // Which months may start comes from the business date.
    const dateless = holding(
      'checkoff.view',
      'checkoff.prepare',
      'settlement_account.view',
      'employer.view',
    );
    expect(startsMonths(dateless)).toBe(false);
  });

  it('includes the file while there is one', () => {
    expect(downloadsList(cycle(), officer)).toBe(true);
    expect(downloadsList(cycle({ list: null }), officer)).toBe(false);
    expect(downloadsList(cycle({ status: 'CLOSED' }), officer)).toBe(false);
    expect(downloadsList(cycle(), holding('checkoff.view'))).toBe(false);
  });
});

it('shows the list in figures, on the day it states', () => {
  const [asked, lines, leftOut] = listFigures(cycle());
  expect(asked).toMatchObject({ amount: 'KES\u00a05,000.00' });
  expect(asked?.caption).toMatch(/7 Sept? 2026/);
  expect(lines?.amount).toBe('1,906');
  expect(leftOut?.amount).toBe('2');
  expect(listFigures(cycle({ list: null }))).toEqual([]);
});
