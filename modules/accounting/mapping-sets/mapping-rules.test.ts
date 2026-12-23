import { describe, expect, it } from 'vitest';
import { permissionHolder } from '@/auth/permissions';
import { permissionScopes } from '@/test/permission-scopes';
import type { MappingSet } from './mapping-contract';
import { parseMappingSetsQuery } from './mapping-query';
import { mappingSetActionState } from './mapping-rules';

const VIEWS = ['account_mapping.view', 'gl_account.view'];
const holder = (codes: string[], branchOnly: string[] = []) =>
  permissionHolder({
    permissions: [...VIEWS, ...codes],
    permission_scopes: permissionScopes([...VIEWS, ...codes], branchOnly),
  });
const maker = holder(['account_mapping.propose']);
const checker = holder(['account_mapping.approve']);

const set = (overrides: Partial<MappingSet> = {}): MappingSet => ({
  id: 's',
  code: 'KE-1',
  name: 'n',
  description: null,
  status: 'DRAFT',
  statusReason: null,
  createdBy: 'maker',
  submittedBy: null,
  submittedAt: null,
  decidedBy: null,
  decidedAt: null,
  retiredBy: null,
  retiredAt: null,
  rowVersion: 0,
  ...overrides,
});

describe('mappingSetActionState', () => {
  it("lets a draft's author edit, submit and cancel it", () => {
    for (const action of ['edit', 'submit', 'cancel'] as const) {
      expect(mappingSetActionState(maker, set(), action, 'maker')).toEqual({ allowed: true });
    }
  });

  it('blocks another preparer with a reason, and lets an approver cancel', () => {
    for (const action of ['edit', 'submit', 'cancel'] as const) {
      expect(mappingSetActionState(maker, set(), action, 'other')).toMatchObject({
        allowed: false,
        reason: expect.stringContaining('Only the person who created this draft') as string,
      });
    }
    expect(mappingSetActionState(checker, set(), 'cancel', 'other')).toEqual({ allowed: true });
  });

  it('never lets the author or the submitter approve, but lets an approver return', () => {
    const pending = set({ status: 'PENDING_APPROVAL', submittedBy: 'sender' });
    expect(mappingSetActionState(checker, pending, 'approve', 'other')).toEqual({ allowed: true });
    for (const person of ['maker', 'sender']) {
      expect(mappingSetActionState(checker, pending, 'approve', person)?.allowed).toBe(false);
    }
    // The platform has no second-person check on a return.
    expect(mappingSetActionState(checker, pending, 'return', 'maker')).toEqual({ allowed: true });
  });

  it('lets anyone but the approver retire an approved set', () => {
    const approved = set({ status: 'APPROVED', decidedBy: 'checker' });
    expect(mappingSetActionState(checker, approved, 'retire', 'maker')).toEqual({ allowed: true });
    expect(mappingSetActionState(checker, approved, 'retire', 'checker')?.allowed).toBe(false);
  });

  it('offers nothing the status rules out: an approved set can only be retired', () => {
    const both = holder(['account_mapping.propose', 'account_mapping.approve']);
    const approved = set({ status: 'APPROVED', decidedBy: 'checker' });
    for (const action of ['edit', 'submit', 'approve', 'return', 'cancel'] as const) {
      expect(mappingSetActionState(both, approved, action, 'maker')).toBeNull();
    }
  });

  it('ignores a grant held at a branch only: the platform checks tenant-wide', () => {
    const branch = holder(['account_mapping.propose'], ['account_mapping.propose']);
    expect(mappingSetActionState(branch, set(), 'edit', 'maker')).toBeNull();
  });
});

describe('parseMappingSetsQuery', () => {
  it('keeps a known status and ignores an unknown one', () => {
    expect(parseMappingSetsQuery(new URLSearchParams('status=APPROVED&page=1&size=10'))).toEqual({
      page: 1,
      size: 10,
      status: 'APPROVED',
    });
    expect(parseMappingSetsQuery(new URLSearchParams('status=ACTIVE&size=7'))).toEqual({
      page: 0,
      size: 20,
      status: null,
    });
  });
});
