import { describe, expect, it } from 'vitest';
import { permissionHolder } from '@/auth/permissions';
import { permissionScopes } from '@/test/permission-scopes';
import { whereToSettle } from './readiness-links';

const holder = (...codes: string[]) =>
  permissionHolder({ permissions: codes, permission_scopes: permissionScopes(codes) });

describe('where a check is settled', () => {
  it('is told to a reader who may open the page', () => {
    expect(whereToSettle('statements_imported', holder('statement.view'))).toEqual({
      href: '/payments/statements',
      label: 'Open statements',
    });
    expect(whereToSettle('statements_imported', holder('till.view'))).toBeNull();
  });

  it('is unknown for a check that no page settles', () => {
    expect(whereToSettle('receipts_cleared', holder('statement.view'))).toBeNull();
    expect(whereToSettle('some_new_check', holder('statement.view'))).toBeNull();
  });
});
