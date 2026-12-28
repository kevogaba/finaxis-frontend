import { describe, expect, it } from 'vitest';
import { closeProblemMessage } from './close-problems';

const NOT_ENDED = 'accounting.fiscal_period_not_ended';

describe('closeProblemMessage', () => {
  it('names the early-close tick only where it is offered', () => {
    expect(closeProblemMessage(NOT_ENDED, 'ask', false)).toMatch(/Tick “Close before/);
    expect(closeProblemMessage(NOT_ENDED, 'ask', true)).toBe(
      "This period hasn't ended yet, and a year's last period can't close early.",
    );
    expect(closeProblemMessage(NOT_ENDED, 'approve', false)).toMatch(
      /didn't ask to close it early/,
    );
  });

  it('explains the causes a close shares, with or without the prefix', () => {
    expect(closeProblemMessage('accounting.fx_revaluation_not_current', 'ask', false)).toMatch(
      /FX revaluation is missing or out of date/,
    );
    expect(closeProblemMessage('inter_branch_not_zero', 'ask', false)).toMatch(/inter-branch/);
  });

  it('has something to say about a cause it does not know', () => {
    expect(closeProblemMessage('accounting.toString', 'ask', false)).toBe(
      'Another check fails. Ask an administrator to look at the period.',
    );
  });
});
