import { describe, expect, it } from 'vitest';

import {
  DEFAULT_LEDGER_PAGE_SIZE,
  LEDGER_CURSOR_MAX_LENGTH,
  isLedgerCursor,
  parseBalanceSheetQuery,
  parseLedgerQuery,
  parsePeriodicReportQuery,
  parseRollupQuery,
} from './report-query';

const PERIOD = '0c000000-0000-4000-8000-00000000000A';
const BRANCH = '0b100000-0000-4000-8000-00000000000a';
const ACCOUNT = '0a000000-0000-4000-8000-000000000003';

const params = (query: string) => new URLSearchParams(query);

describe('parsePeriodicReportQuery', () => {
  it('a uuid fiscal_period_id wins over from and to, lower-cased', () => {
    expect(
      parsePeriodicReportQuery(params(`fiscal_period_id=${PERIOD}&from=2026-01-01&to=2026-02-01`)),
    ).toEqual({
      scope: { kind: 'period', fiscalPeriodId: PERIOD.toLowerCase() },
      branchId: null,
    });
  });

  it('a junk fiscal_period_id falls back to window mode', () => {
    expect(
      parsePeriodicReportQuery(params('fiscal_period_id=junk&from=2026-01-01&to=2026-02-01')),
    ).toEqual({
      scope: { kind: 'window', from: '2026-01-01', to: '2026-02-01' },
      branchId: null,
    });
  });

  it('keeps only real ISO dates (2026-02-30 is null)', () => {
    expect(parsePeriodicReportQuery(params('from=2026-02-30&to=2026-03-01')).scope).toEqual({
      kind: 'window',
      from: null,
      to: '2026-03-01',
    });
    expect(parsePeriodicReportQuery(params('from=01-01-2026')).scope).toEqual({
      kind: 'window',
      from: null,
      to: null,
    });
  });

  it('keeps a uuid branch_id lower-cased and drops anything else', () => {
    expect(parsePeriodicReportQuery(params(`branch_id=${BRANCH.toUpperCase()}`)).branchId).toBe(
      BRANCH.toLowerCase(),
    );
    expect(parsePeriodicReportQuery(params('branch_id=head-office')).branchId).toBeNull();
  });
});

describe('parseRollupQuery', () => {
  it('keeps a uuid root_account_id and drops junk', () => {
    expect(parseRollupQuery(params(`root_account_id=${ACCOUNT}`)).rootAccountId).toBe(ACCOUNT);
    expect(parseRollupQuery(params('root_account_id=1000')).rootAccountId).toBeNull();
    expect(parseRollupQuery(params('')).rootAccountId).toBeNull();
  });

  it('carries the same scope as the periodic reports', () => {
    expect(parseRollupQuery(params(`fiscal_period_id=${PERIOD}`))).toMatchObject({
      scope: { kind: 'period', fiscalPeriodId: PERIOD.toLowerCase() },
      branchId: null,
      rootAccountId: null,
    });
  });
});

describe('parseLedgerQuery', () => {
  it('keeps a v1 token, defaults size 20 and ignores trail', () => {
    const token = 'v1.abc_DEF-123.xyz-_789';
    const query = parseLedgerQuery(params(`cursor=${token}&trail=%5B%22a%22%5D`));
    expect(DEFAULT_LEDGER_PAGE_SIZE).toBe(20);
    expect(query).toEqual({
      cursor: token,
      size: 20,
      from: null,
      to: null,
      branchId: null,
      malformed: false,
    });
    expect(query).not.toHaveProperty('trail');
  });

  it('keeps a valid size and falls back for one outside PAGE_SIZES', () => {
    expect(parseLedgerQuery(params('size=50')).size).toBe(50);
    expect(parseLedgerQuery(params('size=7')).size).toBe(20);
  });

  it('a cursor abc, v1.a.b.c, v1.a+b.c or 4097 characters is malformed and null', () => {
    for (const cursor of [
      'abc',
      'v1.a.b.c',
      'v1.a+b.c',
      `v1.${'a'.repeat(2046)}.${'b'.repeat(2047)}`,
    ]) {
      const query = parseLedgerQuery(params(`cursor=${encodeURIComponent(cursor)}`));
      expect(query.malformed).toBe(true);
      expect(query.cursor).toBeNull();
    }
  });

  it('an empty cursor is treated as absent, not malformed', () => {
    expect(parseLedgerQuery(params('cursor=')).malformed).toBe(false);
  });

  it('keeps window dates and a branch', () => {
    expect(
      parseLedgerQuery(params(`from=2026-01-01&to=2026-07-09&branch_id=${BRANCH}`)),
    ).toMatchObject({ from: '2026-01-01', to: '2026-07-09', branchId: BRANCH });
  });
});

describe('isLedgerCursor', () => {
  it('accepts a v1 token of at most 4096 characters only', () => {
    expect(isLedgerCursor('v1.a.b')).toBe(true);
    expect(isLedgerCursor(`v1.${'a'.repeat(4094)}.b`)).toBe(false);
    expect(isLedgerCursor(`v1.a.${'b'.repeat(LEDGER_CURSOR_MAX_LENGTH - 5)}`)).toBe(true);
    expect(isLedgerCursor(`v1.a.${'b'.repeat(LEDGER_CURSOR_MAX_LENGTH - 4)}`)).toBe(false);
    expect(isLedgerCursor('')).toBe(false);
  });
});

describe('parseBalanceSheetQuery', () => {
  it('keeps a real as_of only', () => {
    expect(parseBalanceSheetQuery(params('as_of=2026-07-09'))).toEqual({
      asOf: '2026-07-09',
      branchId: null,
    });
    expect(parseBalanceSheetQuery(params('as_of=2026-02-30')).asOf).toBeNull();
    expect(parseBalanceSheetQuery(params('as_of=09-07-2026')).asOf).toBeNull();
  });
});
