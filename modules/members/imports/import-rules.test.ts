import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { importNote, isOpenImport, isWorking, seesImports, uploadsImports } from './import-rules';

const holding = (...codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
  branchPermissions: {},
});

describe('who works with imports', () => {
  it('is whoever uploads or approves them, for the whole society', () => {
    expect(seesImports(holding('member.import', 'member.view'))).toBe(true);
    expect(seesImports(holding('member.import_approve', 'member.view'))).toBe(true);
    expect(seesImports(holding('member.import'))).toBe(false);
    expect(seesImports(holding('member.view'))).toBe(false);
    const atOneBranch = {
      permissions: ['member.import'],
      tenantPermissions: [],
      branchPermissions: { 'b-1': ['member.import'] },
    };
    expect(seesImports(atOneBranch)).toBe(false);
  });
  it('uploads with the code for it, and its view', () => {
    expect(uploadsImports(holding('member.import', 'member.view'))).toBe(true);
    expect(uploadsImports(holding('member.import_approve', 'member.view'))).toBe(false);
  });
});

describe('where an import is', () => {
  it('is open until it is closed for good', () => {
    expect(['VALIDATING', 'PENDING', 'APPROVED'].every(isOpenImport)).toBe(true);
    expect(['INVALID', 'REJECTED', 'WITHDRAWN', 'APPLIED', 'FAILED'].some(isOpenImport)).toBe(
      false,
    );
  });
  it('changes by itself while the platform works on it', () => {
    expect(isWorking('VALIDATING') && isWorking('APPROVED')).toBe(true);
    expect(isWorking('PENDING')).toBe(false);
  });
  it('is said in a sentence', () => {
    const passed = { status: 'PENDING', memberCount: 1, flaggedCount: 0 };
    expect(importNote({ ...passed, status: 'VALIDATING' }).text).toMatch(/being checked/);
    expect(importNote({ ...passed, status: 'INVALID' })).toMatchObject({ severity: 'error' });
    expect(importNote(passed).text).toBe(
      'The file can be added to the register. Somebody has to approve it first.',
    );
    expect(importNote({ ...passed, status: 'APPLIED' }).text).toBe(
      '1 member was added to the register.',
    );
    expect(importNote({ status: 'APPLIED', memberCount: 40, flaggedCount: 3 }).text).toBe(
      '40 members were added to the register. 3 of them need a KYC review.',
    );
    expect(importNote({ status: 'APPLIED', memberCount: 2, flaggedCount: 1 }).text).toBe(
      '2 members were added to the register. 1 of them needs a KYC review.',
    );
  });
});
