import { describe, expect, it } from 'vitest';
import { proposalActs } from './proposal-acts';

const ask = (over: Partial<Parameters<typeof proposalActs>[0]> = {}) =>
  proposalActs({
    proposedBy: 'maker',
    callerId: 'checker',
    decides: true,
    proposes: true,
    secondPerson: 'on',
    subject: 'this account',
    ...over,
  });

describe('proposalActs', () => {
  it('lets a second person decide, and nobody without the permission', () => {
    expect(ask()).toEqual({ acts: ['approve', 'reject'] });
    expect(ask({ decides: false })).toEqual({ acts: [] });
  });

  it('lets its proposer only withdraw it while a second person is needed', () => {
    expect(ask({ callerId: 'maker' })).toEqual({
      acts: ['withdraw'],
      note: 'You proposed this account, so someone else must approve it.',
    });
  });

  it('lets its proposer approve it with the switch off, and says how that is recorded', () => {
    const { acts, note } = ask({ callerId: 'maker', secondPerson: 'off' });
    expect(acts).toEqual(['approve', 'withdraw']);
    expect(note).toMatch(/high-severity/);
    expect(ask({ callerId: 'maker', secondPerson: 'off', decides: false }).acts).toEqual([
      'withdraw',
    ]);
  });

  it('says nothing to a proposer who can do nothing about it', () => {
    expect(ask({ callerId: 'maker', proposes: false, decides: false })).toEqual({ acts: [] });
  });
});
