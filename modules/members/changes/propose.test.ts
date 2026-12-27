import { describe, expect, it } from 'vitest';
import { permissionHolder, type PermissionHolder } from '@/auth/permissions';
import { permissionScopes } from '@/test/permission-scopes';
import type { MemberRecord } from '../record/member-record-contract';
import { proposalBlock, statedSections } from './propose';

const HEAD_OFFICE = '0a000000-0000-4000-8000-000000000001';
const WESTLANDS = '0a000000-0000-4000-8000-000000000002';
const member = {
  homeBranchId: HEAD_OFFICE,
  preferredLanguage: 'en',
  displayName: 'Achieng Sample',
  erasedAt: null as string | null,
  status: 'ACTIVE',
  pendingChangeId: null,
  person: {
    firstName: 'Achieng',
    middleName: null,
    lastName: 'Sample',
    dateOfBirth: '14-02-1988',
    placeOfBirth: null,
    occupation: 'Trader',
    gender: 'FEMALE',
    maritalStatus: null,
    nationality: 'KE',
  },
  addresses: [
    {
      type: 'PHYSICAL',
      line1: '1 Moi Avenue',
      line2: null,
      locality: null,
      region: null,
      postalCode: null,
      countryCode: 'KE',
    },
  ],
} as unknown as MemberRecord;

const person = {
  first_name: 'Achieng',
  last_name: 'Sample',
  date_of_birth: '14-02-1988',
  occupation: 'Trader',
  gender: 'FEMALE',
  nationality: 'KE',
};
const address = { address_type: 'PHYSICAL', line1: '1 Moi Avenue', country_code: 'KE' };
const same = {
  home_branch_id: HEAD_OFFICE,
  preferred_language: 'en',
  person,
  addresses: [address],
};

describe('statedSections', () => {
  it('states only what differs, whatever the order of its keys', () => {
    expect(statedSections(member, same)).toEqual({});
    const { first_name: first, ...rest } = person;
    expect(statedSections(member, { ...same, person: { ...rest, first_name: first } })).toEqual({});
    expect(statedSections(member, { ...same, home_branch_id: WESTLANDS })).toEqual({
      home_branch_id: WESTLANDS,
    });
    expect(
      statedSections(member, {
        ...same,
        preferred_language: 'sw',
        person: { ...person, last_name: 'Otieno' },
        addresses: [],
      }),
    ).toEqual({
      preferred_language: 'sw',
      identity: { person: { ...person, last_name: 'Otieno' } },
      addresses: [],
    });
  });

  it('states the one name of a member who is not a person', () => {
    const group = { ...member, person: null, displayName: 'Umoja Group' };
    const body = { ...same, person: undefined, name: 'Umoja Group' };
    expect(statedSections(group, body)).toEqual({});
    expect(statedSections(group, { ...body, name: 'Umoja Traders' })).toEqual({
      identity: { name: 'Umoja Traders' },
    });
  });

  it('states a set whole', () => {
    expect(statedSections(member, { mandate_rule: 'ALL', signatories: [] })).toEqual({
      signatories: { mandate_rule: 'ALL', signatories: [] },
    });
  });
});

describe('proposalBlock', () => {
  const holding = (branch: string | null, ...codes: string[]): PermissionHolder =>
    permissionHolder({
      permissions: codes,
      permission_scopes: permissionScopes(codes, branch ? codes : [], branch ? [branch] : []),
    });
  const codes = ['member.view', 'member.capture'];

  it('lets anybody who captures at the member’s branch propose', () => {
    expect(proposalBlock(member, holding(null, ...codes))).toBeNull();
    expect(proposalBlock(member, holding(null, 'member.view'))).toBe('no-access');
    expect(proposalBlock(member, holding(WESTLANDS, ...codes))).toBe('no-access');
  });

  it.each([
    [{ status: 'EXITED' }, 'not-changeable'],
    [{ status: 'DRAFT' }, 'not-changeable'],
    [{ erasedAt: '2026-09-08T09:00:00Z' }, 'erased'],
    [{ pendingChangeId: 'c-1' }, 'pending'],
  ])('refuses %o', (over, block) => {
    expect(proposalBlock({ ...member, ...over }, holding(null, ...codes))).toBe(block);
  });
});
