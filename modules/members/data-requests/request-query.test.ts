import { describe, expect, it } from 'vitest';
import { dataRequestListPath, parseDataRequestQuery } from './request-query';

const pathOf = (query: string) =>
  dataRequestListPath(parseDataRequestQuery(new URLSearchParams(query)));

describe('the data request query', () => {
  it('starts with the open requests, whatever the address says instead of a status', () => {
    expect(pathOf('')).toBe('/api/v1/data-subject-requests?status=OPEN&page=0&size=20');
    expect(pathOf('status=LATE')).toContain('status=OPEN&page=0');
    expect(pathOf('status=REFUSED&page=2&size=50')).toBe(
      '/api/v1/data-subject-requests?status=REFUSED&page=2&size=50',
    );
  });

  it('asks for overdue ones among the open', () => {
    expect(pathOf('status=OVERDUE')).toContain('status=OPEN&overdue=true');
  });
});
