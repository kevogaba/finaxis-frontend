import { describe, expect, it } from 'vitest';
import { mandateLabel, mandateShortfall, signatoryName } from './signatories-rules';

describe('the signing rule in words', () => {
  it('names the rules, none, and one the platform adds', () => {
    expect(mandateLabel('ANY_TWO')).toBe('Any two signatories');
    expect(mandateLabel(null)).toBe('Not chosen');
    expect(mandateLabel('ANY_THREE')).toBe('Any three');
  });

  it('says how far the signatories are from being able to act', () => {
    expect(mandateShortfall({ required: 2, counted: 1, satisfied: false })).toMatch(
      /^At least 2 signatories are needed, and 1 can sign now\./,
    );
    expect(mandateShortfall({ required: 1, counted: 0, satisfied: false })).toMatch(
      /^At least 1 signatory is needed, and none can sign now\./,
    );
    expect(mandateShortfall({ required: null, counted: 3, satisfied: false })).toBe(
      'Choose how many of them have to sign.',
    );
    expect(mandateShortfall({ required: 2, counted: 2, satisfied: true })).toBeNull();
  });

  it('never leaves a signatory without a name', () => {
    expect(signatoryName({ displayName: null })).toBe('A member of another branch');
  });
});
