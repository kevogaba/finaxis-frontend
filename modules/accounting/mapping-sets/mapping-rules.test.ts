import { describe, expect, it } from 'vitest';
import { permissionHolder } from '@/auth/permissions';
import { permissionScopes } from '@/test/permission-scopes';
import type { MappingSet } from './mapping-contract';
import { parseMappingSetsQuery } from './mapping-query';
import { ONLY_AUTHOR, mappingSetNextSteps } from './mapping-rules';

const VIEWS = ['account_mapping.view', 'gl_account.view'];
const holder = (codes: string[], branchOnly: string[] = []) =>
  permissionHolder({
    permissions: [...VIEWS, ...codes],
    permission_scopes: permissionScopes([...VIEWS, ...codes], branchOnly),
  });
const maker = holder(['account_mapping.propose']);
const checker = holder(['account_mapping.approve']);
const both = holder(['account_mapping.propose', 'account_mapping.approve']);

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

describe('mappingSetNextSteps', () => {
  it("lets a draft's author edit, submit and cancel it", () => {
    expect(mappingSetNextSteps(maker, set(), 'maker')).toEqual({
      actions: ['edit', 'submit', 'cancel'],
    });
  });

  it('offers another preparer nothing and says why, and lets an approver cancel', () => {
    expect(mappingSetNextSteps(maker, set(), 'other')).toEqual({ actions: [], note: ONLY_AUTHOR });
    expect(mappingSetNextSteps(checker, set(), 'other')).toEqual({ actions: ['cancel'] });
    expect(mappingSetNextSteps(both, set(), 'other')).toEqual({
      actions: ['cancel'],
      note: ONLY_AUTHOR,
    });
  });

  it('never lets the author or the submitter approve, but lets an approver return', () => {
    const pending = set({ status: 'PENDING_APPROVAL', submittedBy: 'sender' });
    expect(mappingSetNextSteps(checker, pending, 'other')).toEqual({
      actions: ['approve', 'return'],
    });
    // The platform has no second-person check on a return.
    for (const person of ['maker', 'sender']) {
      expect(mappingSetNextSteps(checker, pending, person)).toEqual({
        actions: ['return'],
        note: 'You prepared this set, so someone else must approve it.',
      });
    }
    expect(mappingSetNextSteps(maker, pending, 'maker')).toEqual({ actions: [] });
  });

  it('lets anyone but the approver retire an approved set, and offers nothing else on it', () => {
    const approved = set({ status: 'APPROVED', decidedBy: 'checker' });
    expect(mappingSetNextSteps(both, approved, 'maker')).toEqual({ actions: ['retire'] });
    expect(mappingSetNextSteps(both, approved, 'checker')).toEqual({
      actions: [],
      note: 'You approved this set, so someone else must retire it.',
    });
    expect(mappingSetNextSteps(maker, approved, 'maker')).toEqual({ actions: [] });
    expect(mappingSetNextSteps(both, set({ status: 'RETIRED' }), 'maker')).toEqual({ actions: [] });
  });

  it('ignores a grant held at a branch only: the platform checks tenant-wide', () => {
    const branch = holder(['account_mapping.propose'], ['account_mapping.propose']);
    expect(mappingSetNextSteps(branch, set(), 'maker')).toEqual({ actions: [] });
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
