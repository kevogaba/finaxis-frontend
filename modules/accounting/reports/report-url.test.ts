import { describe, expect, it } from 'vitest';
import { canonicalReportUrl, reportHref } from './report-url';

const PATH = '/accounting/reports/trial-balance';
const HEAD_OFFICE = '0196c8a2-7d2f-7b1e-8a55-000000000001';

describe('canonicalReportUrl', () => {
  it('returns null when nothing changed', () => {
    const params = new URLSearchParams(`from=2026-01-01&to=2026-09-07&branch_id=${HEAD_OFFICE}`);
    expect(
      canonicalReportUrl(PATH, params, {
        from: '2026-01-01',
        to: '2026-09-07',
        branch_id: HEAD_OFFICE,
      }),
    ).toBeNull();
  });

  it('redirects a missing to and drops cursor and trail, keeping size', () => {
    const params = new URLSearchParams('from=2026-01-01&size=50&cursor=abc&trail=%5B%5D');
    expect(
      canonicalReportUrl(PATH, params, { from: '2026-01-01', to: '2026-09-07', branch_id: null }),
    ).toBe(`${PATH}?from=2026-01-01&size=50&to=2026-09-07`);
  });

  it('rewrites an upper-case branch_id', () => {
    const params = new URLSearchParams(
      `from=2026-01-01&to=2026-09-07&branch_id=${HEAD_OFFICE.toUpperCase()}`,
    );
    expect(
      canonicalReportUrl(PATH, params, {
        from: '2026-01-01',
        to: '2026-09-07',
        branch_id: HEAD_OFFICE,
      }),
    ).toBe(`${PATH}?from=2026-01-01&to=2026-09-07&branch_id=${HEAD_OFFICE}`);
  });
});

describe('reportHref', () => {
  it('reportHref omits null and undefined values', () => {
    expect(
      reportHref('/accounting/reports/ledger/abc', {
        from: '2026-01-01',
        to: null,
        branch_id: undefined,
        root_account_id: 'x',
      }),
    ).toBe('/accounting/reports/ledger/abc?from=2026-01-01&root_account_id=x');
    expect(reportHref(PATH, { from: null })).toBe(PATH);
  });
});
