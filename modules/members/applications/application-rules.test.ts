import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import type { MemberSignatories } from '../record/signatories-contract';
import type {
  Employment,
  MemberIdentifier,
  MemberRecord,
  RelatedParty,
} from '../record/member-record-contract';
import {
  captureAccess,
  captureBranchOptions,
  draftEditBlock,
  draftSections,
  languageOptions,
  memberTypeOptions,
  nextDraftSection,
  recordBack,
  showsRelatedParties,
  sectionAction,
} from './application-rules';

const HEAD_OFFICE = '08000000-0000-4000-8000-000000000001';
const WESTLANDS = '08000000-0000-4000-8000-000000000002';
const CLOSED = '08000000-0000-4000-8000-000000000003';
const CODES = ['member.capture', 'member.view'];

const tenantWide: PermissionHolder = { permissions: CODES, tenantPermissions: CODES };
const atHeadOffice = (selected: boolean): PermissionHolder => ({
  permissions: selected ? CODES : [],
  tenantPermissions: [],
  branchPermissions: { 'member.capture': [HEAD_OFFICE], 'member.view': [HEAD_OFFICE] },
});
const viewer: PermissionHolder = {
  permissions: ['member.view'],
  tenantPermissions: ['member.view'],
};

const entry = (name: string, status: string) => ({ name, code: name, parentId: null, status });
const index = new Map([
  [WESTLANDS, entry('Westlands', 'ACTIVE')],
  [HEAD_OFFICE, entry('Head Office', 'ACTIVE')],
  [CLOSED, entry('Old Town', 'CLOSED')],
]);

describe('captureAccess', () => {
  it('is open tenant-wide, and at a branch while that branch is selected', () => {
    expect(captureAccess(tenantWide)).toBe('open');
    expect(captureAccess(atHeadOffice(true))).toBe('open');
  });

  it('asks for a branch when the code is held at one and none is selected (BG-03)', () => {
    expect(captureAccess(atHeadOffice(false))).toBe('select-branch');
  });

  it('is open where the code is held tenant-wide and its view at one branch', () => {
    const viewAtOne: PermissionHolder = {
      permissions: CODES,
      tenantPermissions: ['member.capture'],
      branchPermissions: { 'member.view': [HEAD_OFFICE] },
    };
    expect(captureAccess(viewAtOne)).toBe('open');
    expect(captureBranchOptions(viewAtOne, index, [])).toEqual([
      { value: HEAD_OFFICE, label: 'Head Office' },
    ]);
  });

  it('is closed without the code', () => {
    expect(captureAccess(viewer)).toBe('none');
  });
});

describe('captureBranchOptions', () => {
  it('offers every active branch tenant-wide, by name', () => {
    expect(captureBranchOptions(tenantWide, index, [])).toEqual([
      { value: HEAD_OFFICE, label: 'Head Office' },
      { value: WESTLANDS, label: 'Westlands' },
    ]);
  });

  it('adds the branches the profile names, for a holder who may not list branches', () => {
    expect(
      captureBranchOptions(tenantWide, new Map(), [{ id: HEAD_OFFICE, name: 'Head Office' }]),
    ).toEqual([{ value: HEAD_OFFICE, label: 'Head Office' }]);
    expect(captureBranchOptions(tenantWide, new Map(), [])).toEqual([]);
  });

  it('offers a branch-scoped holder only their own', () => {
    expect(captureBranchOptions(atHeadOffice(true), index, [])).toEqual([
      { value: HEAD_OFFICE, label: 'Head Office' },
    ]);
  });
});

describe('languageOptions', () => {
  it("offers what the institution's pack supports", () => {
    expect(languageOptions({ supportedLanguages: ['en', 'sw'] })).toEqual([
      { value: 'en', label: 'English' },
      { value: 'sw', label: 'Swahili' },
    ]);
    expect(languageOptions({ supportedLanguages: ['en'] })).toHaveLength(1);
  });

  it('offers English and Swahili to a reader who cannot see the pack', () => {
    expect(languageOptions(null).map(({ value }) => value)).toEqual(['en', 'sw']);
  });

  it('keeps a stored language the pack no longer has', () => {
    expect(languageOptions({ supportedLanguages: ['en'] }, 'fr')).toContainEqual({
      value: 'fr',
      label: 'French',
    });
  });
});

describe('draftEditBlock', () => {
  const draft = { status: 'DRAFT', homeBranchId: HEAD_OFFICE, displayName: 'Amina Sample' };
  const own = { masked: false };

  it('is open to the author of a draft', () => {
    expect(draftEditBlock(draft, own, tenantWide)).toBeNull();
    expect(draftEditBlock(draft, own, atHeadOffice(true))).toBeNull();
  });

  it('says what closes it', () => {
    expect(draftEditBlock({ ...draft, status: 'ACTIVE' }, own, tenantWide)).toBe('not-draft');
    expect(draftEditBlock(draft, own, viewer)).toBe('no-access');
    expect(draftEditBlock({ ...draft, homeBranchId: WESTLANDS }, own, atHeadOffice(true))).toBe(
      'no-access',
    );
    expect(draftEditBlock(draft, own, atHeadOffice(false))).toBe('select-branch');
    expect(draftEditBlock(draft, { masked: true }, tenantWide)).toBe('not-author');
    // Choosing the branch would not open somebody else's.
    expect(draftEditBlock(draft, { masked: true }, atHeadOffice(false))).toBe('not-author');
  });

  it('offers no change to a draft whose details were erased, to its author either', () => {
    const erased = { ...draft, displayName: '[erased]' };
    expect(draftEditBlock(erased, own, tenantWide)).toBe('erased');
    expect(draftEditBlock(erased, null, tenantWide)).toBe('erased');
    expect(draftEditBlock(erased, own, viewer)).toBe('erased');
  });

  it('does not call a draft somebody else’s when its identifiers could not be read', () => {
    expect(draftEditBlock(draft, null, tenantWide)).toBe('unknown');
    expect(draftEditBlock({ ...draft, status: 'ACTIVE' }, null, tenantWide)).toBe('not-draft');
  });
});

describe('the sections of a draft', () => {
  const kin = { kind: 'NEXT_OF_KIN' } as unknown as RelatedParty;
  const nominee = { kind: 'NOMINEE', allocationPercent: '50.00' } as unknown as RelatedParty;
  const identifier = { type: 'PHONE' } as unknown as MemberIdentifier;
  const member = (dateOfBirth: string | null, addresses: number) =>
    ({
      id: 'm-1',
      memberType: 'INDIVIDUAL',
      person: { dateOfBirth },
      addresses: Array.from({ length: addresses }),
    }) as unknown as MemberRecord;

  it('counts personal details once a date of birth is recorded, and addresses once there is one', () => {
    expect(draftSections(member(null, 0), [], [], []).map(({ id, state }) => [id, state])).toEqual([
      ['name', 'added'],
      ['personal', 'not-started'],
      ['addresses', 'not-started'],
      ['identity', 'not-started'],
      ['employment', 'not-started'],
      ['next-of-kin', 'not-started'],
      ['nominees', 'not-started'],
      ['beneficiaries', 'not-started'],
      ['documents', 'unknown'],
    ]);
    expect(
      draftSections(member('01-02-1990', 1), [identifier], [kin], [])
        .filter(({ optional }) => !optional)
        .every(({ state }) => state === 'added'),
    ).toBe(true);
  });

  const signing = (people: string[], satisfied = false) =>
    ({ signatories: people, satisfied }) as unknown as MemberSignatories;

  it('holds a group up until enough of its signatories can sign', () => {
    const section = (set: MemberSignatories | null) =>
      draftSections(
        { ...member(null, 0), memberType: 'GROUP', person: null },
        [identifier],
        [],
        [],
        set,
      ).find(({ id }) => id === 'signatories');
    expect(section(signing([]))).toMatchObject({
      state: 'not-started',
      href: '/members/m-1/edit/signatories/new',
    });
    expect(section(signing(['a']))).toMatchObject({
      state: 'to-finish',
      href: '/members/m-1/signatories',
    });
    expect(section(signing(['a', 'b'], true))?.state).toBe('added');
    expect(section(null)?.state).toBe('unknown');
  });

  it('leads to a first document, and then to the tab, but never waits for one', () => {
    const of = (documents: unknown[]) =>
      draftSections(member('01-02-1990', 0), [identifier], [kin], [], null, documents as never);
    const section = (documents: unknown[]) => of(documents).find(({ id }) => id === 'documents');
    expect(section([])).toMatchObject({
      state: 'not-started',
      optional: true,
      href: '/members/m-1/edit/documents/new',
    });
    expect(section([{}])).toMatchObject({ state: 'added', href: '/members/m-1/documents' });
    expect(nextDraftSection(of([]))).toBeNull();
  });

  it('asks a joint, group or corporate member only for what it can have', () => {
    const of = (memberType: string) =>
      draftSections({ ...member(null, 0), memberType, person: null }, [], [], [], signing([]));
    expect(of('JOINT').map(({ id }) => id)).toEqual([
      'name',
      'addresses',
      'identity',
      'signatories',
      'next-of-kin',
      'nominees',
      'beneficiaries',
      'documents',
    ]);
    // Only an email address, so nothing waits for it.
    expect(nextDraftSection(of('JOINT'))?.id).toBe('signatories');
    for (const type of ['GROUP', 'CORPORATE']) {
      expect(of(type).map(({ id }) => id)).toEqual([
        'name',
        'addresses',
        'identity',
        'signatories',
        'documents',
      ]);
      expect(nextDraftSection(of(type))?.id).toBe('identity');
    }
  });

  it('claims nothing about what it could not read', () => {
    const sections = draftSections(member('01-02-1990', 0), null, null, null);
    expect(sections.find(({ id }) => id === 'identity')?.state).toBe('unknown');
    expect(nextDraftSection(sections)).toBeNull();
  });

  it('adds the addresses on one page of steps, and edits them on their own tab', () => {
    const addresses = (count: number) =>
      draftSections(member(null, count), [], [], []).find(({ id }) => id === 'addresses')?.href;
    expect(addresses(0)).toBe('/members/m-1/edit/addresses');
    expect(addresses(1)).toBe('/members/m-1/addresses');
  });

  it('adds the first of a kind on its own form, and leads to the tab after', () => {
    const href = (parties: RelatedParty[]) =>
      draftSections(member(null, 0), [], parties, []).find(({ id }) => id === 'nominees')?.href;
    expect(href([kin])).toBe('/members/m-1/edit/related-parties/nominee/new');
    expect(href([nominee])).toBe('/members/m-1/related-parties');
    // Nobody else can be added, which the tab explains.
    expect(href(Array.from({ length: 20 }, () => kin))).toBe('/members/m-1/related-parties');
  });

  it('adds the first employment on its form, and never makes it the next step', () => {
    const employment = (employments: Employment[] | null) =>
      draftSections(member(null, 0), [], [], employments).find(({ id }) => id === 'employment');
    expect(employment([])).toMatchObject({
      state: 'not-started',
      optional: true,
      href: '/members/m-1/edit/employment/new',
    });
    expect(employment([{ id: 'e-1' } as unknown as Employment])).toMatchObject({
      state: 'added',
      href: '/members/m-1/employment',
    });
    expect(employment(null)).toMatchObject({ state: 'unknown', href: '/members/m-1/employment' });
  });

  it('leads to the first unfinished section, and never to the addresses', () => {
    expect(nextDraftSection(draftSections(member(null, 0), [], [], []))?.id).toBe('personal');
    expect(nextDraftSection(draftSections(member('01-02-1990', 0), [], [], []))?.id).toBe(
      'identity',
    );
    expect(nextDraftSection(draftSections(member('01-02-1990', 0), [identifier], [], []))?.id).toBe(
      'next-of-kin',
    );
    const unfinished = nextDraftSection(
      draftSections(member('01-02-1990', 0), [identifier], [kin, nominee], []),
    );
    expect(unfinished && sectionAction(unfinished)).toEqual({
      verb: 'Edit',
      full: 'Edit nominees',
    });
    expect(
      nextDraftSection(draftSections(member('01-02-1990', 0), [identifier], [kin], [])),
    ).toBeNull();
  });
});

describe('memberTypeOptions', () => {
  const values = (...args: Parameters<typeof memberTypeOptions>) =>
    memberTypeOptions(...args).map(({ value }) => value);
  const all = ['INDIVIDUAL', 'JOINT', 'GROUP', 'CORPORATE'];

  it('offers what the by-laws in force admit', () => {
    const bylaws = {
      allowedMemberTypes: ['GROUP', 'INDIVIDUAL'] as const,
      effectiveFrom: '2026-07-04',
    };
    expect(memberTypeOptions(bylaws, '2026-07-04')).toEqual([
      { value: 'INDIVIDUAL', label: 'Individual' },
      { value: 'GROUP', label: 'Group' },
    ]);
    // Not started yet: the version before it holds, which this one doesn't tell.
    expect(values(bylaws, '2026-07-03')).toEqual(all);
    // No business date to tell by: another day could name rules that are not in force.
    expect(values(bylaws, null)).toEqual(all);
  });

  it('offers a person alone without by-laws, and every type to someone who can’t see them', () => {
    expect(values(null, '2026-07-04')).toEqual(['INDIVIDUAL']);
    expect(values(undefined, '')).toEqual(all);
  });
});

describe('showsRelatedParties', () => {
  const read = (count: number) => ({
    ok: true as const,
    value: { parties: Array.from({ length: count }, () => ({})) },
  });
  it('keeps the tab where somebody is recorded, or where that could not be read', () => {
    expect(showsRelatedParties(null)).toBe(true);
    expect(showsRelatedParties(read(1))).toBe(true);
    expect(showsRelatedParties(read(0))).toBe(false);
    expect(showsRelatedParties({ ok: false })).toBe(true);
  });
});

describe('recordBack', () => {
  it('returns to the list the member is on', () => {
    expect(recordBack('ACTIVE')).toEqual({ href: '/members', label: 'Back to the register' });
    expect(recordBack('DORMANT').href).toBe('/members?status=DORMANT');
    expect(recordBack('DRAFT')).toEqual({
      href: '/members/applications',
      label: 'Back to applications',
    });
    expect(recordBack('SUBMITTED').href).toBe('/members/applications');
  });
});
