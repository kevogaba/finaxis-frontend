import { describe, expect, it } from 'vitest';
import { milestoneText } from './buildup-rules';

describe('members behind on shares', () => {
  it('says which part was due', () => {
    expect(milestoneText({ milestone: 'INITIAL' })).toBe('The first part');
    expect(milestoneText({ milestone: 'FULL' })).toBe('The full minimum');
    expect(milestoneText({ milestone: 'LATER' })).toBe('An amount due');
  });
});
