import { can, canAllAtBranch, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { countryName } from '@/lib/countries';
import { formatBusinessDate } from '@/lib/format';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { languageName } from '@/modules/administration/regulatory-profile/profile-rules';
import { MEMBER_CAPTURE, MEMBER_CHANGE_APPROVE } from '../members-permissions';
import type { MemberPerson } from '../record/member-record-contract';
import { documentLabel } from '../record/documents-rules';
import { addressLines, identifierTypeLabel } from '../record/member-record-rules';
import { mandateLabel, signatoryName } from '../record/signatories-rules';
import type {
  ChangedEmployment,
  ChangedParty,
  ChangeValues,
  MemberChange,
} from './change-contract';

/** What the queue calls each status: a pending one waits for somebody here. */
export const CHANGE_STATUS_LABELS = {
  PENDING: 'To decide',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
} as const;

const SECTIONS: Readonly<Record<string, string>> = {
  HOME_BRANCH: 'Home branch',
  IDENTITY: 'Name and personal details',
  ADDRESSES: 'Addresses',
  LANGUAGE: 'Preferred language',
  IDENTIFIERS: 'Identity and contacts',
  RELATED_PARTIES: 'Next of kin and nominees',
  EMPLOYMENT: 'Employment',
  SIGNATORIES: 'Signatories',
  DOCUMENTS: 'Documents',
};

export const sectionLabel = (section: string) => SECTIONS[section] ?? humanizeEnum(section);

/** What a change touches, as a list row says it. */
export const sectionList = (sections: readonly string[]) =>
  sections
    // Every change has room for files, so they are its subject only when they are all of it.
    .filter((section) => section !== 'DOCUMENTS' || sections.length === 1)
    .map(sectionLabel)
    .join(', ');

/** One thing that changes: its lines before and after, `null` where it wasn't, or won't be. */
export interface ChangeRow {
  label: string;
  before: string[] | null;
  after: string[] | null;
}

export interface SectionView {
  id: string;
  title: string;
  rows: ChangeRow[];
  /** The entries of a set that stay as they are. */
  kept: number;
}

/** The entries that differ on the two sides of a set, those of one key on one row. */
function setRows<T extends { changed: boolean }>(
  { old, new: next }: { old: readonly T[]; new: readonly T[] },
  labelOf: (entry: T) => string,
  linesOf: (entry: T) => string[],
): Pick<SectionView, 'rows' | 'kept'> {
  const added = next.filter(({ changed }) => changed);
  const rows = old
    .filter(({ changed }) => changed)
    .map((entry): ChangeRow => {
      const label = labelOf(entry);
      const place = added.findIndex((candidate) => labelOf(candidate) === label);
      const [match] = place === -1 ? [] : added.splice(place, 1);
      return { label, before: linesOf(entry), after: match ? linesOf(match) : null };
    });
  return {
    rows: [
      ...rows,
      ...added.map((entry) => ({ label: labelOf(entry), before: null, after: linesOf(entry) })),
    ],
    kept: next.filter(({ changed }) => !changed).length,
  };
}

const present = (lines: readonly (string | null)[]) =>
  lines.filter((line): line is string => Boolean(line));

type PersonField = readonly [string, string, (person: MemberPerson) => string | null];
const PERSON_FIELDS: readonly PersonField[] = [
  ['first_name', 'First name', (person) => person.firstName],
  ['middle_name', 'Middle name', (person) => person.middleName],
  ['last_name', 'Last name', (person) => person.lastName],
  [
    'date_of_birth',
    'Date of birth',
    (person) => person.dateOfBirth && formatBusinessDate(person.dateOfBirth, 'short'),
  ],
  ['place_of_birth', 'Place of birth', (person) => person.placeOfBirth],
  ['occupation', 'Occupation', (person) => person.occupation],
  ['gender', 'Gender', (person) => person.gender && humanizeEnum(person.gender)],
  [
    'marital_status',
    'Marital status',
    (person) => person.maritalStatus && humanizeEnum(person.maritalStatus),
  ],
  ['nationality', 'Nationality', (person) => person.nationality && countryName(person.nationality)],
];

function identityRows({ old, new: next, changedFields }: NonNullable<ChangeValues['identity']>) {
  const one = (label: string, before: string | null, after: string | null): ChangeRow => ({
    label,
    before: before === null ? null : [before],
    after: after === null ? null : [after],
  });
  return [
    ...(changedFields.includes('name') ? [one('Name', old.name, next.name)] : []),
    ...PERSON_FIELDS.filter(([field]) => changedFields.includes(field)).map(([, label, value]) =>
      one(label, old.person && value(old.person), next.person && value(next.person)),
    ),
  ];
}

const KIND_LABELS: Readonly<Record<string, string>> = { NEXT_OF_KIN: 'Next of kin' };
const partyLabel = ({ kind, fullName }: ChangedParty) =>
  `${KIND_LABELS[kind] ?? humanizeEnum(kind)}: ${fullName}`;
const partyLines = (party: ChangedParty) =>
  present([
    party.relationship,
    party.allocationPercent && `Share ${party.allocationPercent}%`,
    party.contact,
    party.dateOfBirth && `Born ${formatBusinessDate(party.dateOfBirth, 'short')}`,
    party.identificationNumber &&
      `${party.identificationType ? identifierTypeLabel(party.identificationType) : 'Number'} ${party.identificationNumber}`,
    party.guardianName &&
      `Guardian ${present([party.guardianName, party.guardianContact]).join(', ')}`,
  ]);

const employmentLines = (employment: ChangedEmployment) => [
  `From ${formatBusinessDate(employment.fromDate, 'short')}${
    employment.toDate ? ` to ${formatBusinessDate(employment.toDate, 'short')}` : ''
  }`,
  ...(employment.payrollNumber ? [`Payroll number ${employment.payrollNumber}`] : []),
];

const HIDDEN_BRANCH = 'A branch you can’t view';

/** What a change does, section by section, in the order the platform lists them. */
export function changeViews(values: ChangeValues): SectionView[] {
  const { homeBranch, identity, addresses, language, identifiers } = values;
  const { relatedParties, employments, signatories } = values;
  const views: SectionView[] = [];
  const add = (id: string, section: string, content: Pick<SectionView, 'rows' | 'kept'>) =>
    views.push({ id, title: sectionLabel(section), ...content });
  if (homeBranch) {
    add('home-branch', 'HOME_BRANCH', {
      rows: [
        {
          label: 'Home branch',
          before: [homeBranch.oldName ?? HIDDEN_BRANCH],
          after: [homeBranch.newName ?? HIDDEN_BRANCH],
        },
      ],
      kept: 0,
    });
  }
  if (identity) add('identity', 'IDENTITY', { rows: identityRows(identity), kept: 0 });
  if (addresses) {
    add(
      'addresses',
      'ADDRESSES',
      setRows(
        addresses,
        ({ address }) => humanizeEnum(address.type),
        ({ address }) => addressLines(address),
      ),
    );
  }
  if (language) {
    add('language', 'LANGUAGE', {
      rows: [
        {
          label: 'Preferred language',
          before: [languageName(language.old)],
          after: [languageName(language.new)],
        },
      ],
      kept: 0,
    });
  }
  if (identifiers) {
    add(
      'identifiers',
      'IDENTIFIERS',
      setRows(
        identifiers,
        ({ type }) => identifierTypeLabel(type),
        ({ value, expiresOn }) => [
          value,
          ...(expiresOn ? [`Expires ${formatBusinessDate(expiresOn, 'short')}`] : []),
        ],
      ),
    );
  }
  if (relatedParties) {
    add('related-parties', 'RELATED_PARTIES', setRows(relatedParties, partyLabel, partyLines));
  }
  if (employments) {
    add(
      'employment',
      'EMPLOYMENT',
      setRows(
        employments,
        ({ employerName }) => employerName ?? 'An employer that is gone',
        employmentLines,
      ),
    );
  }
  if (signatories) {
    const { old, new: next, changedFields } = signatories;
    const people = setRows(
      { old: old.signatories, new: next.signatories },
      signatoryName,
      ({ role, memberNumber }) => present([role, memberNumber]),
    );
    add('signatories', 'SIGNATORIES', {
      rows: [
        ...(changedFields.includes('mandate_rule')
          ? [
              {
                label: 'Who has to sign',
                before: [mandateLabel(old.mandateRule)],
                after: [mandateLabel(next.mandateRule)],
              },
            ]
          : []),
        ...people.rows,
      ],
      kept: people.kept,
    });
  }
  return views;
}

/** Every number but an email: who approves a change types each one it writes again
 * (`IdentifierType.retypedAtApproval`). */
export const RETYPED_NUMBERS = [
  'NATIONAL_ID',
  'PASSPORT',
  'TAX_ID',
  'REGISTRATION_NUMBER',
  'PHONE',
] as const;

export const numbersToType = (values: ChangeValues | null): string[] =>
  (values?.identifiers?.new ?? [])
    .filter(({ type, changed }) => changed && RETYPED_NUMBERS.some((known) => known === type))
    .map(({ type }) => type);

/**
 * The files an approval asks for that the change doesn't have (`MemberChangeChecks`). The platform
 * says so only when somebody approves (MG-23), so the page works it out.
 */
export function missingEvidence(
  values: ChangeValues | null,
  documents: readonly string[],
): string[] {
  if (values === null) return [];
  const { identifiers, relatedParties, signatories } = values;
  const written = numbersToType(values);
  const changed = [...(identifiers?.old ?? []), ...(identifiers?.new ?? [])].filter(
    (identifier) => identifier.changed,
  );
  const people = [...(relatedParties?.old ?? []), ...(relatedParties?.new ?? [])];
  const asked: readonly (readonly [string, boolean])[] = [
    ['ID_SCAN', written.includes('NATIONAL_ID') || written.includes('PASSPORT')],
    ['REGISTRATION_CERTIFICATE', written.includes('REGISTRATION_NUMBER')],
    ['MANDATE', signatories !== null],
    [
      'SIGNED_FORM',
      changed.some(({ type }) => type === 'PHONE') ||
        people.some(({ kind, changed: differs }) => differs && kind !== 'NEXT_OF_KIN'),
    ],
  ];
  return asked.flatMap(([type, needed]) => (needed && !documents.includes(type) ? [type] : []));
}

const or = new Intl.ListFormat('en-GB', { type: 'disjunction' });

/** Why nobody can approve a change yet. Only who proposed it adds files to it. */
export const missingEvidenceNote = (types: readonly string[], own: boolean): string =>
  `This change can’t be approved yet: it has no ${or.format(
    types.map((type) => documentLabel(type).toLowerCase()),
  )}. ${own ? 'Add what is missing.' : 'Who proposed it can add it.'}`;

export type ChangeAct = 'approve' | 'reject' | 'withdraw';

type Decided = Pick<MemberChange, 'status' | 'proposedBy' | 'values'>;

/** The branches a change is decided at: the member's, and the one they move to. */
const holdsAtBranches = (
  holder: PermissionHolder,
  code: string,
  homeBranchId: string,
  { values }: Decided,
) =>
  [homeBranchId, values?.homeBranch?.new ?? homeBranchId].every((branchId) =>
    canAllAtBranch(holder, withViews([code]), branchId),
  );

/** The two checks that can keep a proposer from approving their own change, as the society set
 * them; `unknown` where they can't be read, and then the platform's refusal explains. */
export interface ChangeSwitches {
  changes: SwitchState;
  /** Asked too of a change that adds a number a document proves. */
  verification: SwitchState;
}
const BOTH_ON: ChangeSwitches = { changes: 'on', verification: 'on' };

/** What the change adds that an approval also verifies: a phone number is typed again, not proven. */
export const addsProvenNumber = (values: ChangeValues | null): boolean =>
  numbersToType(values).some((type) => type !== 'PHONE');

/** What this person could do to a pending change with the right branch selected. */
function possibleActs(
  change: Decided,
  homeBranchId: string,
  userId: string | undefined,
  holder: PermissionHolder,
  switches: ChangeSwitches,
): ChangeAct[] {
  if (change.status !== 'PENDING' || userId === undefined) return [];
  const own = change.proposedBy === userId;
  const decides =
    (!own || switches.changes !== 'on') &&
    holdsAtBranches(holder, MEMBER_CHANGE_APPROVE, homeBranchId, change);
  const approves =
    decides &&
    change.values !== null &&
    (!own || switches.verification !== 'on' || !addsProvenNumber(change.values));
  const withdraws = own && canAllAtBranch(holder, withViews([MEMBER_CAPTURE]), homeBranchId);
  return [
    ...(approves ? (['approve'] as const) : []),
    ...(decides ? (['reject'] as const) : []),
    ...(withdraws ? (['withdraw'] as const) : []),
  ];
}

const codeOf = (act: ChangeAct) => (act === 'withdraw' ? MEMBER_CAPTURE : MEMBER_CHANGE_APPROVE);

/**
 * What this person can do to a change now. Who proposed it takes it back, and somebody else decides
 * unless the society turned that off.
 */
export const changeActs = (
  change: Decided,
  homeBranchId: string,
  userId: string | undefined,
  holder: PermissionHolder,
  switches: ChangeSwitches = BOTH_ON,
): ChangeAct[] =>
  possibleActs(change, homeBranchId, userId, holder, switches).filter((act) =>
    can(holder, codeOf(act)),
  );

/** Whether this person can add files to the change, or take them off: who proposed it, while it
 * waits, where it was proposed with room for files. */
export const takesFiles = (
  change: Decided & Pick<MemberChange, 'sections'>,
  homeBranchId: string,
  userId: string | undefined,
  holder: PermissionHolder,
): boolean =>
  change.sections.includes('DOCUMENTS') &&
  changeActs(change, homeBranchId, userId, holder).includes('withdraw');

/** What stands between this person and the change, where they can act on it. */
export function changeNote(
  change: Decided,
  homeBranchId: string,
  userId: string | undefined,
  holder: PermissionHolder,
  switches: ChangeSwitches = BOTH_ON,
): string | undefined {
  if (change.status !== 'PENDING') return undefined;
  const possible = possibleActs(change, homeBranchId, userId, holder, switches);
  if (possible.length > 0 && !possible.some((act) => can(holder, codeOf(act)))) {
    return 'To act on this change, choose the member’s branch at the top of the page.';
  }
  if (change.proposedBy !== userId || possible.includes('approve')) return undefined;
  return possible.includes('reject') && change.values !== null
    ? 'You proposed this change and it adds a number a document proves, so somebody else has to approve it.'
    : 'You proposed this change, so somebody else has to approve it.';
}
