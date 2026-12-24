import { describe, expect, it } from 'vitest';
import { memberTypeLabel, registerCountLabel } from './member-rules';

describe('memberTypeLabel', () => {
  it.each([
    ['INDIVIDUAL', 'Individual'],
    ['JOINT', 'Joint'],
    ['GROUP', 'Group'],
    // The by-laws page's own word for it.
    ['CORPORATE', 'Corporate'],
    ['TRUST_FUND', 'Trust fund'],
  ])('%s reads %s', (type, label) => {
    expect(memberTypeLabel(type)).toBe(label);
  });
});

describe('registerCountLabel', () => {
  it("never shows a branch-scoped count as the society's", () => {
    expect(registerCountLabel(1, false)).toBe('1 member');
    expect(registerCountLabel(3, false)).toBe('3 members');
    expect(registerCountLabel(3, true)).toBe('3 members you can view');
  });
});
