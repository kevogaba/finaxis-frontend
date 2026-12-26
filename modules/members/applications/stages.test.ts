import { describe, expect, it } from 'vitest';
import { APPLICATION_STAGES, applicationsHref, recordBack, stageOf } from './stages';

describe('the stages of an application', () => {
  it('has a tab for each status, drafts at the plain address', () => {
    expect(APPLICATION_STAGES.map(({ status, label }) => [status, label])).toEqual([
      ['DRAFT', 'Drafts'],
      ['SUBMITTED', 'To verify'],
      ['UNDER_REVIEW', 'To decide'],
      ['APPROVED', 'To admit'],
      ['REJECTED', 'Rejected'],
      ['WITHDRAWN', 'Withdrawn'],
    ]);
    expect(applicationsHref('DRAFT')).toBe('/members/applications');
    expect(applicationsHref('UNDER_REVIEW')).toBe('/members/applications/to-decide');
    expect(applicationsHref('SOMETHING_NEW')).toBe('/members/applications');
  });

  it('reads a stage from the address, and nothing else', () => {
    expect(stageOf('to-verify')?.status).toBe('SUBMITTED');
    expect(stageOf('')).toBeUndefined();
    expect(stageOf('new')).toBeUndefined();
  });
});

describe('recordBack', () => {
  it('returns to the list the member is on', () => {
    expect(recordBack('ACTIVE')).toEqual({ href: '/members', label: 'Back to the register' });
    expect(recordBack('DORMANT').href).toBe('/members?status=DORMANT');
    expect(recordBack('DRAFT')).toEqual({
      href: '/members/applications',
      label: 'Back to applications',
    });
    expect(recordBack('SUBMITTED').href).toBe('/members/applications/to-verify');
  });
});
