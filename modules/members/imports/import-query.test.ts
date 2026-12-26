import { describe, expect, it } from 'vitest';
import { importsPath, parseImportQuery } from './import-query';

const parsed = (query: string) => parseImportQuery(new URLSearchParams(query));

describe('the imports list', () => {
  it('has every import unless the address names a status', () => {
    expect(importsPath(parsed(''))).toBe('/api/v1/member-imports?page=0&size=20');
    expect(importsPath(parsed('status=PENDING&page=1'))).toBe(
      '/api/v1/member-imports?status=PENDING&page=1&size=20',
    );
    expect(parsed('status=NO')).toEqual(parsed(''));
  });
});
