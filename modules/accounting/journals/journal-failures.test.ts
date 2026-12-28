import { describe, expect, it } from 'vitest';
import { journalProblemMessage } from './journal-failures';

describe('journalProblemMessage', () => {
  it.each([
    ['accounting.settlement_not_reducing', /reduce its balance by no more than what is there/],
    ['accounting.account_not_postable', /Realised FX gain or loss account must be active/],
    ['unbalanced_posting', /^Debits and credits must be equal/],
    ['accounting.exchange_rate_outside_tolerance', /too far from the approved daily rate/],
    ['accounting.exchange_rate_reference_missing', /no approved daily rate/],
    ['accounting.posting_date_in_future', /^The posting date is after today's business date\.$/],
    ['accounting.fiscal_period_closed', /period is closed/],
  ])('explains %s', (code, message) => {
    expect(journalProblemMessage(code)).toMatch(message);
  });

  it('has something to say about a check it does not know, and never the code', () => {
    expect(journalProblemMessage('accounting.toString')).toBe(
      'Another check fails. Ask an administrator to look at the journal.',
    );
  });
});
