import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));

vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));

const service = await import('./report-service');

const PERIOD = '0c000000-0000-4000-8000-00000000000a';
const BRANCH = '0b100000-0000-4000-8000-00000000000a';
const ACCOUNT = '0a000000-0000-4000-8000-000000000003';
const CURSOR = `v1.${'a'.repeat(200)}.${'b'.repeat(200)}`;

/** The path and schema of the one request the service made. */
function lastRequest(): { path: string; schema: unknown } {
  const call = apiGet.mock.calls.at(-1);
  if (!call) throw new Error('no request was made');
  return { path: call[0] as string, schema: call[1] };
}

describe('report service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiGet.mockResolvedValue({});
  });

  it('trial balance by period sends fiscal_period_id only', async () => {
    await service.getTrialBalance({ fiscalPeriodId: PERIOD }, null);
    expect(lastRequest().path).toBe(
      `/api/v1/accounting/reports/trial-balance?fiscal_period_id=${PERIOD}`,
    );
  });

  it('trial balance by window sends from=01-01-2026&to=07-09-2026 and branch_id only when set', async () => {
    await service.getTrialBalance({ from: '2026-01-01', to: '2026-09-07' }, null);
    expect(lastRequest().path).toBe(
      '/api/v1/accounting/reports/trial-balance?from=01-01-2026&to=07-09-2026',
    );
    await service.getTrialBalance({ from: '2026-01-01', to: '2026-09-07' }, BRANCH);
    expect(lastRequest().path).toBe(
      `/api/v1/accounting/reports/trial-balance?from=01-01-2026&to=07-09-2026&branch_id=${BRANCH}`,
    );
  });

  it('sends exclude_closing_journals only when the closing journals are left out', async () => {
    await service.getTrialBalance({ fiscalPeriodId: PERIOD }, null, true);
    expect(lastRequest().path).toBe(
      `/api/v1/accounting/reports/trial-balance?fiscal_period_id=${PERIOD}&exclude_closing_journals=true`,
    );
  });

  it('income statement by window sends from and to only, never fiscal_period_id', async () => {
    await service.getIncomeStatement({ from: '2026-01-01', to: '2026-01-31' }, null);
    expect(lastRequest().path).toBe(
      '/api/v1/accounting/reports/income-statement?from=01-01-2026&to=31-01-2026',
    );
  });

  it('rollup sends root_account_id only when set', async () => {
    await service.getAccountRollup({ fiscalPeriodId: PERIOD }, null, null);
    expect(lastRequest().path).toBe(
      `/api/v1/accounting/reports/account-rollup?fiscal_period_id=${PERIOD}`,
    );
    await service.getAccountRollup({ from: '2026-01-01', to: '2026-01-31' }, BRANCH, ACCOUNT);
    expect(lastRequest().path).toBe(
      `/api/v1/accounting/reports/account-rollup?from=01-01-2026&to=31-01-2026&branch_id=${BRANCH}&root_account_id=${ACCOUNT}`,
    );
  });

  it('balance sheet sends as_of as dd-MM-yyyy', async () => {
    await service.getBalanceSheet('2026-07-09', null);
    expect(lastRequest().path).toBe('/api/v1/accounting/reports/balance-sheet?as_of=09-07-2026');
  });

  it('the statements ask for the year earlier only when wanted', async () => {
    await service.getBalanceSheet('2026-07-09', BRANCH, true);
    expect(lastRequest().path).toBe(
      `/api/v1/accounting/reports/balance-sheet?as_of=09-07-2026&branch_id=${BRANCH}&comparative=true`,
    );
    await service.getIncomeStatement({ fiscalPeriodId: PERIOD }, null, true);
    expect(lastRequest().path).toBe(
      `/api/v1/accounting/reports/income-statement?fiscal_period_id=${PERIOD}&comparative=true`,
    );
  });

  it('the classified statements send the scope, the year earlier and a chosen language', async () => {
    await service.getCashFlow({ from: '2026-01-01', to: '2026-07-09' }, BRANCH, {
      comparative: false,
      languageCode: null,
    });
    expect(lastRequest().path).toBe(
      `/api/v1/accounting/reports/cash-flow-statement?from=01-01-2026&to=09-07-2026&branch_id=${BRANCH}`,
    );
    await service.getChangesInEquity({ fiscalPeriodId: PERIOD }, null, {
      comparative: true,
      languageCode: 'sw',
    });
    expect(lastRequest().path).toBe(
      `/api/v1/accounting/reports/changes-in-equity?fiscal_period_id=${PERIOD}&comparative=true&language_code=sw`,
    );
  });

  it('ledger sends from, to, size always and the cursor unchanged', async () => {
    await service.getAccountLedger({
      accountId: ACCOUNT,
      from: '2026-01-01',
      to: '2026-07-09',
      branchId: null,
      cursor: CURSOR,
      size: 20,
    });
    expect(lastRequest().path).toBe(
      `/api/v1/accounting/reports/gl-accounts/${ACCOUNT}/ledger?from=01-01-2026&to=09-07-2026&cursor=${CURSOR}&size=20`,
    );
  });

  it('ledger drops a malformed cursor before the request', async () => {
    await service.getAccountLedger({
      accountId: ACCOUNT,
      from: '2026-01-01',
      to: '2026-07-09',
      branchId: BRANCH,
      cursor: 'v1.a+b.c',
      size: 10,
    });
    expect(lastRequest().path).toBe(
      `/api/v1/accounting/reports/gl-accounts/${ACCOUNT}/ledger?from=01-01-2026&to=09-07-2026&branch_id=${BRANCH}&size=10`,
    );
  });

  it('account balance sends branch_id only when set', async () => {
    await service.getAccountBalance(ACCOUNT, null);
    expect(lastRequest().path).toBe(`/api/v1/accounting/gl-accounts/${ACCOUNT}/balance`);
    await service.getAccountBalance(ACCOUNT, BRANCH);
    expect(lastRequest().path).toBe(
      `/api/v1/accounting/gl-accounts/${ACCOUNT}/balance?branch_id=${BRANCH}`,
    );
  });

  it('a malformed account id rejects before any request', async () => {
    await expect(
      service.getAccountLedger({
        accountId: '../etc',
        from: '2026-01-01',
        to: '2026-07-09',
        branchId: null,
        cursor: null,
        size: 20,
      }),
    ).rejects.toThrow();
    await expect(service.getAccountBalance('1000', null)).rejects.toThrow();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('ledgerCursorRefusal maps both codes, with and without the accounting. prefix, else null', () => {
    expect(service.ledgerCursorRefusal('accounting.report_cursor_invalid')).toBe('invalid');
    expect(service.ledgerCursorRefusal('report_cursor_invalid')).toBe('invalid');
    expect(service.ledgerCursorRefusal('accounting.report_cursor_stale')).toBe('stale');
    expect(service.ledgerCursorRefusal('report_cursor_stale')).toBe('stale');
    // An account's own statement has codes of its own.
    expect(service.ledgerCursorRefusal('accounting.statement_cursor_invalid')).toBe('invalid');
    expect(service.ledgerCursorRefusal('accounting.statement_cursor_stale')).toBe('stale');
    expect(service.ledgerCursorRefusal('accounting.report_range_invalid')).toBeNull();
    expect(service.ledgerCursorRefusal(null)).toBeNull();
  });
});
