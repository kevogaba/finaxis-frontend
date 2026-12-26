import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import {
  decisionNote,
  importActs,
  importNote,
  isOpenImport,
  isWorking,
  seesImports,
  uploadsImports,
} from './import-rules';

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

describe('what a person can do to an import', () => {
  const both = holding('member.import', 'member.import_approve', 'member.view');
  const checker = holding('member.import_approve', 'member.view');
  const batch = (status: string) => ({ status, proposedBy: 'u-1' });

  it('is decided by a second person, and withdrawn by its author', () => {
    expect(importActs(batch('PENDING'), 'u-2', both, 'on')).toEqual(['approve', 'reject']);
    expect(importActs(batch('PENDING'), 'u-1', both, 'on')).toEqual(['withdraw']);
    expect(
      importActs(batch('PENDING'), 'u-2', holding('member.import', 'member.view'), 'on'),
    ).toEqual([]);
  });
  it('is decided by its author where the check is off, or can’t be read', () => {
    const all = ['approve', 'reject', 'withdraw'];
    expect(importActs(batch('PENDING'), 'u-1', both, 'off')).toEqual(all);
    expect(importActs(batch('PENDING'), 'u-1', both, 'unknown')).toEqual(all);
  });
  it('is withdrawn at any time before it is closed, and decided only after its check', () => {
    expect(importActs(batch('VALIDATING'), 'u-1', both, 'off')).toEqual(['withdraw']);
    expect(importActs(batch('APPROVED'), 'u-1', both, 'off')).toEqual(['withdraw']);
    expect(importActs(batch('VALIDATING'), 'u-2', both, 'on')).toEqual([]);
    expect(importActs(batch('INVALID'), 'u-1', both, 'off')).toEqual([]);
    expect(importActs(batch('PENDING'), undefined, both, 'off')).toEqual([]);
  });
  it('tells its author that somebody else decides', () => {
    expect(decisionNote(batch('PENDING'), 'u-1', both, 'on')).toBe(
      'You uploaded this file, so somebody else has to decide.',
    );
    expect(decisionNote(batch('PENDING'), 'u-1', both, 'off')).toBeUndefined();
    expect(decisionNote(batch('PENDING'), 'u-2', checker, 'on')).toBeUndefined();
    expect(decisionNote(batch('APPLIED'), 'u-1', both, 'on')).toBeUndefined();
  });
});
