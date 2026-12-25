import { describe, expect, it } from 'vitest';
import { employerListApiPath, parseEmployerQuery } from './employer-query';

const path = (query: string) => employerListApiPath(parseEmployerQuery(new URLSearchParams(query)));

describe('the employer list’s query', () => {
  it('asks for the first page of every employer', () => {
    expect(path('')).toBe('/api/v1/tenant/employers?page=0&size=20');
  });

  it('sends the search, the status and what waits', () => {
    expect(path('q=+tea+&status=INACTIVE&pending=true&page=2')).toBe(
      '/api/v1/tenant/employers?q=tea&status=INACTIVE&pending=true&page=2&size=20',
    );
  });

  it('drops what the platform would refuse', () => {
    expect(path('q=++&status=CLOSED&pending=false')).toBe(
      '/api/v1/tenant/employers?page=0&size=20',
    );
    expect(parseEmployerQuery(new URLSearchParams({ q: 'x'.repeat(300) })).q).toHaveLength(200);
  });
});
