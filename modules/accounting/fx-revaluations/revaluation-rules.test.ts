import { describe, expect, it } from 'vitest';
import {
  adjustmentText,
  canReadRevaluations,
  canRunRevaluation,
  openRun,
  revaluationState,
} from './revaluation-rules';

const RUN = ['fx_revaluation.run', 'fx_revaluation.view', 'gl_account.view', 'journal.view'];

describe('revaluation permissions', () => {
  it('needs every code the platform pairs with a run, held tenant-wide', () => {
    expect(canRunRevaluation({ permissions: [], tenantPermissions: RUN })).toBe(true);
    for (const missing of RUN) {
      const held = RUN.filter((code) => code !== missing);
      expect(canRunRevaluation({ permissions: RUN, tenantPermissions: held })).toBe(false);
    }
    expect(canReadRevaluations({ permissions: ['fx_revaluation.view'] })).toBe(false);
  });
});

describe('revaluationState', () => {
  const preview = { applicable: true, missingRateCurrencies: [], linesAdjusted: 0 };
  it('puts a missing rate first, since the adjusted count leaves those balances out', () => {
    expect(revaluationState({ ...preview, missingRateCurrencies: ['USD'] })).toBe('missingRates');
    expect(revaluationState({ ...preview, applicable: false })).toBe('none');
    expect(revaluationState(preview)).toBe('current');
    expect(revaluationState({ ...preview, linesAdjusted: 1 })).toBe('due');
  });
});

describe('openRun', () => {
  const due = { state: 'due', periodStatus: 'OPEN', ended: true } as const;
  it('opens a due run, and leaves what it cannot read to the platform', () => {
    expect(openRun(due)).toEqual({ open: true });
    expect(openRun({ state: 'due', periodStatus: null, ended: null })).toEqual({ open: true });
  });
  it('says which step a run waits for, the period first', () => {
    const waits = (note: RegExp) => ({
      open: false,
      note: expect.stringMatching(note) as string,
    });
    expect(openRun({ ...due, periodStatus: 'CLOSED', ended: false })).toEqual(waits(/Reopen it/));
    expect(openRun({ ...due, periodStatus: 'FUTURE' })).toEqual(waits(/isn't open/));
    expect(openRun({ ...due, ended: false })).toEqual(waits(/last day/));
    expect(openRun({ ...due, state: 'missingRates', ended: false })).toEqual(waits(/last day/));
  });
  it('leaves a run out, with no note, when the period is locked or nothing can be adjusted', () => {
    expect(openRun({ ...due, periodStatus: 'LOCKED' })).toEqual({ open: false });
    // The page's own notice names the missing rates.
    expect(openRun({ ...due, state: 'missingRates' })).toEqual({ open: false });
    for (const state of ['current', 'none'] as const) {
      expect(openRun({ ...due, state, ended: false })).toEqual({ open: false });
    }
  });
});

describe('adjustmentText', () => {
  it('says the sign in words and keeps every digit past the minor unit', () => {
    expect(adjustmentText('400.000000', 'KES')).toMatch(/^Gain KES\s400\.00$/);
    expect(adjustmentText('-400.000000', 'KES')).toMatch(/^Loss KES\s400\.00$/);
    expect(adjustmentText('-0.000000', 'KES')).toBe('No change');
  });
});
