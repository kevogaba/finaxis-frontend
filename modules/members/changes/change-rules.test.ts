import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import type { ChangeValues, MemberChange } from './change-contract';
import {
  changeActs,
  changeNote,
  changeViews,
  missingEvidence,
  missingEvidenceNote,
  numbersToType,
  sectionList,
} from './change-rules';

const HOME = '0b000000-0000-4000-8000-000000000001';
const OTHER = '0b000000-0000-4000-8000-000000000002';
const ME = '0a000000-0000-4000-8000-000000000001';
const JANE = '0a000000-0000-4000-8000-000000000002';

const NONE: ChangeValues = {
  homeBranch: null,
  identity: null,
  addresses: null,
  language: null,
  identifiers: null,
  relatedParties: null,
  employments: null,
  signatories: null,
};
const number = (
  type: string,
  value: string,
  changed: boolean,
  expiresOn: string | null = null,
) => ({
  type,
  value,
  expiresOn,
  changed,
});
const party = (kind: string, fullName: string, changed: boolean, share: string | null = null) => ({
  kind,
  fullName,
  relationship: 'Sister',
  contact: '****0102',
  allocationPercent: share,
  dateOfBirth: null,
  guardianName: null,
  guardianContact: null,
  identificationType: null,
  identificationNumber: null,
  changed,
});

describe('sectionList', () => {
  it('names what a change touches, in words', () => {
    expect(sectionList(['HOME_BRANCH', 'IDENTIFIERS', 'DOCUMENTS'])).toBe(
      'Home branch, Identity and contacts',
    );
    expect(sectionList(['DOCUMENTS'])).toBe('Documents');
    expect(sectionList(['NEW_SECTION'])).toBe('New section');
  });
});

describe('changeViews', () => {
  it('shows the fields of a person that change, and no other', () => {
    const person = {
      firstName: 'Achieng',
      middleName: null,
      lastName: 'Sample',
      dateOfBirth: '14-02-1988',
      placeOfBirth: null,
      occupation: 'Teacher',
      gender: 'FEMALE',
      maritalStatus: 'SINGLE',
      nationality: 'KE',
    };
    const [view] = changeViews({
      ...NONE,
      identity: {
        old: { name: null, person },
        new: { name: null, person: { ...person, lastName: 'Otieno', maritalStatus: 'MARRIED' } },
        changedFields: ['last_name', 'marital_status'],
      },
    });
    expect(view).toEqual({
      id: 'identity',
      title: 'Name and personal details',
      rows: [
        { label: 'Last name', before: ['Sample'], after: ['Otieno'] },
        { label: 'Marital status', before: ['Single'], after: ['Married'] },
      ],
      kept: 0,
    });
  });

  it('pairs a number with the one it replaces, and counts those that stay', () => {
    const [view] = changeViews({
      ...NONE,
      identifiers: {
        old: [
          number('NATIONAL_ID', '****4567', false),
          number('PHONE', '*********0101', true),
          number('PASSPORT', '****2345', true, '30-06-2031'),
        ],
        new: [
          number('EMAIL', 'a***@example.com', true),
          number('NATIONAL_ID', '****4567', false),
          number('PHONE', '*********0199', true),
        ],
        changedFields: [],
      },
    });
    expect(view?.rows).toEqual([
      { label: 'Phone', before: ['*********0101'], after: ['*********0199'] },
      { label: 'Passport', before: ['****2345', 'Expires 30 Jun 2031'], after: null },
      { label: 'Email', before: null, after: ['a***@example.com'] },
    ]);
    expect(view?.kept).toBe(1);
  });

  it('shows a person whose share changes once, on both sides', () => {
    const [view] = changeViews({
      ...NONE,
      relatedParties: {
        old: [party('NOMINEE', 'Atieno', true, '100.00'), party('NEXT_OF_KIN', 'Atieno', false)],
        new: [
          party('NOMINEE', 'Atieno', true, '60.00'),
          party('NOMINEE', 'Baraka', true, '40.00'),
          party('NEXT_OF_KIN', 'Atieno', false),
        ],
        changedFields: [],
      },
    });
    expect(view?.rows.map(({ label }) => label)).toEqual(['Nominee: Atieno', 'Nominee: Baraka']);
    expect(view?.rows[0]?.before).toContain('Share 100.00%');
    expect(view?.rows[0]?.after).toContain('Share 60.00%');
    expect(view?.rows[1]?.before).toBeNull();
    expect(view?.kept).toBe(1);
  });

  it('names branches, languages, employers and signatories, or says it can’t', () => {
    const views = changeViews({
      ...NONE,
      homeBranch: {
        old: HOME,
        new: OTHER,
        oldName: 'Head Office',
        newName: null,
      },
      language: { old: 'en', new: 'sw', changedFields: [] },
      employments: {
        old: [],
        new: [
          {
            employerId: HOME,
            employerName: 'Tea Factory',
            payrollNumber: '**17',
            fromDate: '01-01-2020',
            toDate: null,
            changed: true,
          },
        ],
        changedFields: [],
      },
      signatories: {
        old: { mandateRule: 'ANY_ONE', signatories: [] },
        new: {
          mandateRule: 'ALL',
          signatories: [
            { memberId: ME, role: 'Chair', memberNumber: null, displayName: null, changed: true },
          ],
        },
        changedFields: ['mandate_rule'],
      },
    });
    expect(views.map(({ rows }) => rows)).toEqual([
      [{ label: 'Home branch', before: ['Head Office'], after: ['A branch you can’t view'] }],
      [{ label: 'Preferred language', before: ['English'], after: ['Swahili'] }],
      [
        {
          label: 'Tea Factory',
          before: null,
          after: ['From 1 Jan 2020', 'Payroll number **17'],
        },
      ],
      [
        { label: 'Who has to sign', before: ['Any one signatory'], after: ['All signatories'] },
        { label: 'A member of another branch', before: null, after: ['Chair'] },
      ],
    ]);
  });
});

describe('numbersToType', () => {
  it('is every official number and phone the change writes, never an email', () => {
    expect(
      numbersToType({
        ...NONE,
        identifiers: {
          old: [],
          new: [
            number('EMAIL', 'a***@example.com', true),
            number('NATIONAL_ID', '****4567', false),
            number('TAX_ID', '****432Z', true),
            number('PHONE', '****0199', true),
          ],
          changedFields: [],
        },
      }),
    ).toEqual(['TAX_ID', 'PHONE']);
    expect(numbersToType(null)).toEqual([]);
  });
});

describe('missingEvidence', () => {
  const lacks = (values: Partial<ChangeValues>, documents: string[] = []) =>
    missingEvidence({ ...NONE, ...values }, documents);

  it('is what an approval asks for that the change doesn’t have yet', () => {
    const identifiers = (type: string) => ({
      old: [],
      new: [number(type, '***', true)],
      changedFields: [],
    });
    expect(lacks({ identifiers: identifiers('PASSPORT') })).toEqual(['ID_SCAN']);
    expect(lacks({ identifiers: identifiers('PASSPORT') }, ['ID_SCAN'])).toEqual([]);
    expect(lacks({ identifiers: identifiers('REGISTRATION_NUMBER') })).toEqual([
      'REGISTRATION_CERTIFICATE',
    ]);
    expect(lacks({ identifiers: identifiers('PHONE') })).toEqual(['SIGNED_FORM']);
    expect(lacks({ identifiers: identifiers('EMAIL') })).toEqual([]);
    expect(
      lacks({
        identifiers: { old: [number('PHONE', '***', true)], new: [], changedFields: [] },
      }),
    ).toEqual(['SIGNED_FORM']);
    expect(
      lacks({
        relatedParties: { old: [], new: [party('NEXT_OF_KIN', 'A', true)], changedFields: [] },
      }),
    ).toEqual([]);
    expect(
      lacks({
        relatedParties: { old: [party('BENEFICIARY', 'A', true)], new: [], changedFields: [] },
        signatories: {
          old: { mandateRule: null, signatories: [] },
          new: { mandateRule: null, signatories: [] },
          changedFields: [],
        },
      }),
    ).toEqual(['MANDATE', 'SIGNED_FORM']);
    expect(missingEvidence(null, [])).toEqual([]);
  });
});

describe('missingEvidenceNote', () => {
  it('says what is missing, and who can add it', () => {
    expect(missingEvidenceNote(['SIGNED_FORM'], false)).toBe(
      'This change can’t be approved yet: it has no signed form. Who proposed it can add it.',
    );
    expect(missingEvidenceNote(['MANDATE', 'SIGNED_FORM'], true)).toBe(
      'This change can’t be approved yet: it has no signing mandate or signed form. Add what is missing.',
    );
  });
});

describe('changeActs', () => {
  const holder = (codes: string[], over: Partial<PermissionHolder> = {}): PermissionHolder => ({
    permissions: ['member.view', ...codes],
    tenantPermissions: ['member.view', ...codes],
    branchPermissions: {},
    ...over,
  });
  const change = (over: Partial<MemberChange> = {}) => ({
    status: 'PENDING',
    proposedBy: JANE,
    values: NONE,
    ...over,
  });

  it('lets a second person decide, and only who proposed it take it back', () => {
    const both = holder(['member_change.approve', 'member.capture']);
    expect(changeActs(change(), HOME, ME, both)).toEqual(['approve', 'reject']);
    expect(changeActs(change({ proposedBy: ME }), HOME, ME, both)).toEqual(['withdraw']);
    expect(changeActs(change(), HOME, ME, holder(['member.capture']))).toEqual([]);
    expect(changeActs(change({ status: 'APPROVED' }), HOME, ME, both)).toEqual([]);
    // Its values are gone: nothing is left to approve.
    expect(changeActs(change({ values: null }), HOME, ME, both)).toEqual(['reject']);
  });

  it('lets who proposed it decide too once the society turned the second person off', () => {
    const both = holder(['member_change.approve', 'member.capture']);
    const off = { changes: 'off', verification: 'on' } as const;
    const own = change({ proposedBy: ME });
    expect(changeActs(own, HOME, ME, both, off)).toEqual(['approve', 'reject', 'withdraw']);
    expect(changeNote(own, HOME, ME, both, off)).toBeUndefined();
    expect(changeActs(own, HOME, ME, holder(['member.capture']), off)).toEqual(['withdraw']);
    expect(changeActs(change(), HOME, ME, both, off)).toEqual(['approve', 'reject']);
  });

  it('keeps the second person for a number a document proves, until that check is off as well', () => {
    const both = holder(['member_change.approve', 'member.capture']);
    const withNumber = (type: string, changed = true) =>
      change({
        proposedBy: ME,
        values: {
          ...NONE,
          identifiers: { changedFields: [], old: [], new: [number(type, '***', changed)] },
        },
      });
    const off = { changes: 'off', verification: 'on' } as const;
    expect(changeActs(withNumber('NATIONAL_ID'), HOME, ME, both, off)).toEqual([
      'reject',
      'withdraw',
    ]);
    expect(changeNote(withNumber('NATIONAL_ID'), HOME, ME, both, off)).toMatch(
      /adds a number a document proves/,
    );
    expect(changeActs(withNumber('PHONE'), HOME, ME, both, off)).toContain('approve');
    expect(changeActs(withNumber('NATIONAL_ID', false), HOME, ME, both, off)).toContain('approve');
    expect(
      changeActs(withNumber('NATIONAL_ID'), HOME, ME, both, {
        changes: 'off',
        verification: 'off',
      }),
    ).toContain('approve');
  });

  it('asks for the new branch too when the member moves', () => {
    const atHome = holder([], {
      permissions: ['member.view', 'member_change.approve'],
      branchPermissions: { 'member_change.approve': [HOME] },
    });
    const move = { old: HOME, new: OTHER, oldName: 'A', newName: 'B' };
    expect(changeActs(change(), HOME, ME, atHome)).toEqual(['approve', 'reject']);
    expect(changeActs(change({ values: { ...NONE, homeBranch: move } }), HOME, ME, atHome)).toEqual(
      [],
    );
  });

  it('tells who holds it at the branch to choose the branch', () => {
    const elsewhere = holder([], {
      branchPermissions: { 'member_change.approve': [HOME] },
    });
    expect(changeActs(change(), HOME, ME, elsewhere)).toEqual([]);
    expect(changeNote(change(), HOME, ME, elsewhere)).toMatch(/choose the member’s branch/);
    expect(
      changeNote(change({ proposedBy: ME }), HOME, ME, holder(['member_change.approve'])),
    ).toMatch(/You proposed this change, so somebody else/);
    expect(changeNote(change(), HOME, ME, holder([]))).toBeUndefined();
  });
});
