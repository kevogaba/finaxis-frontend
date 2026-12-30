import { describe, expect, it } from 'vitest';
import { waitedFor } from './waited-for';

describe('how long somebody has waited', () => {
  it.each([
    ['2026-09-07T09:59:40Z', 'Just now'],
    ['2026-09-07T10:05:00Z', 'Just now'],
    ['2026-09-07T09:59:00Z', '1 minute'],
    ['2026-09-07T09:01:00Z', '59 minutes'],
    ['2026-09-07T08:30:00Z', '1 hour'],
    ['2026-09-06T10:00:00Z', '1 day'],
    ['2026-09-04T09:00:00Z', '3 days'],
  ])('since %s has waited %s', (since, text) => {
    expect(waitedFor(since, new Date('2026-09-07T10:00:00Z'))).toBe(text);
  });
});
