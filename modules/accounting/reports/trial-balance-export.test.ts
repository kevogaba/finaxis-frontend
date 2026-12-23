import { describe, expect, it } from 'vitest';
import { trialBalanceExportFailure } from './trial-balance-export';

describe('trialBalanceExportFailure', () => {
  it.each([
    [400, 'accounting.report_export_too_large', /more than 10,000 accounts/],
    [429, 'rate_limit_exceeded', /5 files in the last minute/],
    [401, null, /session has expired/],
    [403, 'forbidden', /can't export/],
    [422, 'accounting.report_range_too_wide', /with these dates/],
    [502, null, /couldn't prepare/],
  ])('%i %s says what to do', (status, code, message) => {
    expect(trialBalanceExportFailure(status, code)).toMatch(message);
  });
});
