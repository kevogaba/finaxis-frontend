import { describe, expect, it } from 'vitest';
import { countLabel, memberTypeLabel, MEMBERS } from './member-rules';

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

describe('countLabel', () => {
  it("never shows a branch-scoped count as the society's", () => {
    expect(countLabel(1, MEMBERS, false)).toBe('1 member');
    expect(countLabel(3, MEMBERS, false)).toBe('3 members');
    expect(countLabel(3, MEMBERS, true)).toBe('3 members you can view');
    const noun = { one: 'draft', many: 'drafts' };
    expect(countLabel(1, noun, true)).toBe('1 draft you can view');
  });
});
