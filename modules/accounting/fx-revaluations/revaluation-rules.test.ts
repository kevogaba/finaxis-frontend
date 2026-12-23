import { describe, expect, it } from 'vitest';
import {
  adjustmentText,
  canReadRevaluations,
  canRunRevaluation,
  revaluationState,
  runBlock,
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

describe('runBlock', () => {
  const due = { state: 'due', periodStatus: 'OPEN', ended: true } as const;
  it('allows a due run, and leaves what it cannot read to the platform', () => {
    expect(runBlock(due)).toBeNull();
    expect(runBlock({ state: 'due', periodStatus: null, ended: null })).toBeNull();
  });
  it('names the first thing to fix', () => {
    expect(runBlock({ ...due, periodStatus: 'CLOSED', ended: false })).toMatch(/Reopen it/);
    expect(runBlock({ ...due, periodStatus: 'LOCKED' })).toMatch(/locked/);
    expect(runBlock({ ...due, periodStatus: 'FUTURE' })).toMatch(/isn't open/);
    expect(runBlock({ ...due, ended: false })).toMatch(/last day/);
    expect(runBlock({ ...due, state: 'missingRates' })).toMatch(/closing rates/);
    expect(runBlock({ ...due, state: 'current' })).toMatch(/nothing to adjust/);
    expect(runBlock({ ...due, state: 'none' })).toMatch(/nothing to adjust/);
  });
});

describe('adjustmentText', () => {
  it('says the sign in words and keeps every digit past the minor unit', () => {
    expect(adjustmentText('400.000000', 'KES')).toMatch(/^Gain KES\s400\.00$/);
    expect(adjustmentText('-400.000000', 'KES')).toMatch(/^Loss KES\s400\.00$/);
    expect(adjustmentText('-0.000000', 'KES')).toBe('No change');
  });
});
