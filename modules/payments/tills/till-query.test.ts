import { describe, expect, it } from 'vitest';
import { parseTillQuery, tillListApiPath } from './till-query';

describe('till query', () => {
  it('keeps what the platform takes, and drops the rest', () => {
    const branch = '22222222-2222-4222-8222-222222222222';
    const query = parseTillQuery(new URLSearchParams({ status: 'ACTIVE', branch_id: branch }));
    expect(tillListApiPath(query)).toBe(
      `/api/v1/tills?status=ACTIVE&branch_id=${branch}&page=0&size=20`,
    );
    const wrong = parseTillQuery(new URLSearchParams({ status: 'OPEN', branch_id: '../x' }));
    expect(tillListApiPath(wrong)).toBe('/api/v1/tills?page=0&size=20');
  });
});
