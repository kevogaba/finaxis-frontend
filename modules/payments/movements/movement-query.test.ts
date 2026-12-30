import { describe, expect, it } from 'vitest';
import { movementsApi, parseMovementQuery } from './movement-query';

const read = (query: string) =>
  movementsApi(parseMovementQuery(new URLSearchParams(query)), '2026-09-07');

describe('the list of movements', () => {
  it('sends a status the platform knows, and drops anything else', () => {
    expect(read('status=SENT&page=2')).toBe(
      '/api/v1/treasury-transfers?status=SENT&page=2&size=20',
    );
    expect(read('status=LOST')).toBe('/api/v1/treasury-transfers?page=0&size=20');
  });

  it('asks for what is late as what was sent and expected before today', () => {
    expect(read('status=LATE')).toBe(
      '/api/v1/treasury-transfers?status=SENT&expected_before=07-09-2026&page=0&size=20',
    );
  });
});
