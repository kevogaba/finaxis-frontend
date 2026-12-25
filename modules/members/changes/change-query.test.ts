import { describe, expect, it } from 'vitest';
import { changeQueuePath, parseChangeQuery } from './change-query';

describe('parseChangeQuery', () => {
  it('lists what waits for a decision, or the status the address names', () => {
    const query = (text: string) => parseChangeQuery(new URLSearchParams(text));
    expect(query('')).toEqual({ status: 'PENDING', page: 0, size: 20 });
    expect(query('status=NOPE&page=2').status).toBe('PENDING');
    expect(changeQueuePath(query('status=REJECTED&page=1&size=50'))).toBe(
      '/api/v1/member-changes?status=REJECTED&page=1&size=50',
    );
  });
});
