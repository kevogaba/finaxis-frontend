import { describe, expect, it } from 'vitest';
import { exportFailureMessage, exportQuery, exportWindowError } from './audit-export';

describe('exportQuery', () => {
  it('forwards only whitelisted, non-blank filters', () => {
    const forwarded = exportQuery(
      new URLSearchParams(
        'action=branch.update&outcome=%20&page=3&size=50&occurred_from=2026-09-01T00:00:00Z&evil=1',
      ),
    );
    expect(Object.fromEntries(forwarded)).toEqual({
      action: 'branch.update',
      occurred_from: '2026-09-01T00:00:00Z',
    });
  });
});

describe('exportWindowError', () => {
  const from = '2026-09-01T00:00:00.000Z';
  it('accepts a window of up to 31 days', () => {
    expect(exportWindowError(from, '2026-10-02T00:00:00.000Z')).toBeNull();
  });
  it('refuses a longer window, a reversed one and a missing end', () => {
    expect(exportWindowError(from, '2026-10-02T00:00:00.001Z')).toMatch(/31 days/);
    expect(exportWindowError('2026-09-02T00:00:00.000Z', from)).toMatch(/after From/);
    expect(exportWindowError(from, '')).toMatch(/both/);
  });
});

describe('exportFailureMessage', () => {
  it('names each refusal by its code or status', () => {
    expect(exportFailureMessage(400, 'audit.export_too_large')).toMatch(/10,000 events/);
    expect(exportFailureMessage(429, null)).toMatch(/5 files/);
    expect(exportFailureMessage(400, 'invalid_parameter')).toMatch(/31 days/);
    expect(exportFailureMessage(403, 'forbidden')).toMatch(/can't export/);
    expect(exportFailureMessage(502, null)).toMatch(/couldn't prepare/);
  });
});
