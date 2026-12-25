import {
  actionableBranchIds,
  can,
  canAllAtBranch,
  type PermissionHolder,
} from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { withCurrent, type SelectOption } from '@/lib/countries';
import type { BranchIndexEntry } from '@/lib/api/lookups';
import { shortId } from '@/lib/format';
import { MEMBER_TYPES, type MemberType } from '@/modules/administration/bylaws/bylaw-contract';
import { languageName } from '@/modules/administration/regulatory-profile/profile-rules';
import type {
  Employment,
  MemberIdentifier,
  MemberRecord,
  RelatedParty,
} from '../record/member-record-contract';
import type { MemberDocument } from '../record/documents-contract';
import type { MemberSignatories } from '../record/signatories-contract';
import { registerHref } from '../record/member-record-rules';
import { REGISTER_STATUSES } from '../register/member-contract';
import { hasNextOfKin, isIndividual, memberTypeLabel } from '../register/member-rules';
import { MEMBER_CAPTURE } from '../members-permissions';
import { KIND_WORDS, kindState, noRoomFor, type PartyKind } from './related-parties-schema';

export const APPLICATIONS_PATH = '/members/applications';

/** Whether the code and its view are held tenant-wide, or at some one branch. */
function holdsCapture(holder: PermissionHolder): boolean {
  const codes = withViews([MEMBER_CAPTURE]);
  // Either code can be the one held at a branch, with the other held tenant-wide.
  const branches = codes.flatMap((code) => holder.branchPermissions?.[code] ?? []);
  return [null, ...branches].some((branchId) => canAllAtBranch(holder, codes, branchId));
}

/**
 * Whether this person can start an application now. The platform's route also checks the code in the
 * selected context (BG-03), so a holder at one branch has to select it first.
 */
export function captureAccess(holder: PermissionHolder): 'open' | 'select-branch' | 'none' {
  if (!holdsCapture(holder)) return 'none';
  return can(holder, MEMBER_CAPTURE) ? 'open' : 'select-branch';
}

/**
 * The home branches an application can name: ACTIVE ones where the holder captures. The profile's
 * own branches are added to the index, which is empty for a holder without `branch.view`.
 */
export function captureBranchOptions(
  holder: PermissionHolder,
  index: ReadonlyMap<string, BranchIndexEntry>,
  profileBranches: readonly { id: string; name: string }[],
): SelectOption[] {
  const names = new Map(profileBranches.map(({ id, name }) => [id, name]));
  for (const [id, entry] of index) {
    if (entry.status === null || entry.status === 'ACTIVE') names.set(id, entry.name);
    else names.delete(id);
  }
  return actionableBranchIds(holder, MEMBER_CAPTURE, names.keys())
    .map((id) => ({ value: id, label: names.get(id) ?? `Branch ${shortId(id)}` }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * The types an application can be for. `bylaws` is the newest approved version, `null` for an
 * institution with none, and `undefined` where this person can't see it: they are then offered every
 * type, and so is anyone while that version has not started, since the one before it still holds, or
 * where no business date says whether it has.
 */
export function memberTypeOptions(
  bylaws: { allowedMemberTypes: readonly MemberType[]; effectiveFrom: string } | null | undefined,
  /** The business date, ISO, or `null` where it can't be read. */
  day: string | null,
): SelectOption[] {
  // Without by-laws the platform takes an individual and nobody else.
  const admitted =
    bylaws === null
      ? ['INDIVIDUAL']
      : bylaws === undefined || day === null || bylaws.effectiveFrom > day
        ? MEMBER_TYPES
        : MEMBER_TYPES.filter((type) => bylaws.allowedMemberTypes.includes(type));
  return admitted.map((type) => ({ value: type, label: memberTypeLabel(type) }));
}

/** Offered to a reader without `regulatory_policy.view`, who can't be shown the pack's own list. A
 * language the pack lacks is then refused on save. */
const LANGUAGES_WITHOUT_A_PACK: readonly string[] = ['en', 'sw'];

/** The languages the society writes to its members in, with the stored one always among them. */
export function languageOptions(
  pack: { supportedLanguages: readonly string[] } | null,
  current?: string,
): SelectOption[] {
  const options = (pack?.supportedLanguages ?? LANGUAGES_WITHOUT_A_PACK).map((code) => ({
    value: code,
    label: languageName(code),
  }));
  return withCurrent(options, current).map((option) => ({
    ...option,
    label: languageName(option.value),
  }));
}

export type DraftEditBlock =
  'erased' | 'not-draft' | 'no-access' | 'unknown' | 'not-author' | 'select-branch';

/** What the platform leaves of a name it erased (`DataProtection.ERASED_TEXT`). The record has no
 * flag of its own (MG-13), and an erased draft stays a draft. */
const ERASED_NAME = '[erased]';
export const isErased = ({ displayName }: Pick<MemberRecord, 'displayName'>) =>
  displayName === ERASED_NAME;

/**
 * Why this person can't change the application, or `null` when they can. The platform names no
 * author (MG-2), but reads a draft's identifiers whole to its author and to nobody else, so
 * `masked` says it, and identifiers that could not be read leave it unknown.
 */
export function draftEditBlock(
  member: Pick<MemberRecord, 'status' | 'homeBranchId' | 'displayName'>,
  identifiers: { masked: boolean } | null,
  holder: PermissionHolder,
): DraftEditBlock | null {
  if (member.status !== 'DRAFT') return 'not-draft';
  if (isErased(member)) return 'erased';
  if (!canAllAtBranch(holder, withViews([MEMBER_CAPTURE]), member.homeBranchId)) return 'no-access';
  if (identifiers === null) return 'unknown';
  if (identifiers.masked) return 'not-author';
  return can(holder, MEMBER_CAPTURE) ? null : 'select-branch';
}

export const ERASED =
  "This person's details were erased on request, so the application can't be changed.";
export const NOT_AUTHOR = 'Only the person who started this application can change it.';

/** Why the record offers no change, where the reader can do something about it. */
export const DRAFT_NOTE: Partial<Record<DraftEditBlock, string>> = {
  erased: ERASED,
  'not-author': NOT_AUTHOR,
  'select-branch': 'To change this application, choose its branch at the top of the page.',
  unknown:
    "We couldn't check whether you can change this application. Reload the page to try again.",
};

export interface DraftSection {
  id:
    | 'name'
    | 'personal'
    | 'addresses'
    | 'identity'
    | 'employment'
    | 'signatories'
    | 'documents'
    | 'next-of-kin'
    | 'nominees'
    | 'beneficiaries';
  label: string;
  /** `unknown`: its read failed, so the page can't say. */
  state: 'added' | 'to-finish' | 'not-started' | 'unknown';
  /** An application can go without it. */
  optional?: true;
  href: string;
}

/**
 * What an application is made of, as far as this page can tell: the platform publishes no list of
 * what is still missing (MG-1), so a section is "Added" by the design's own rule. Only a person has
 * personal details and an employer, and nobody is a group's or a company's next of kin.
 */
export function draftSections(
  member: Pick<MemberRecord, 'id' | 'memberType' | 'person' | 'addresses'>,
  identifiers: readonly MemberIdentifier[] | null,
  parties: readonly RelatedParty[] | null,
  employments: readonly Employment[] | null,
  /** Read only for a member who is not one person. */
  signatories: MemberSignatories | null = null,
  documents: readonly MemberDocument[] | null = null,
): DraftSection[] {
  const added = (is: boolean) => (is ? 'added' : 'not-started');
  const record = `/members/${member.id}`;
  const edit = (section: string) => `${record}/edit/${section}`;
  /** The first of a kind is added from here; the tab then holds them and the way to each. */
  const ofKind = (id: DraftSection['id'], kind: PartyKind): DraftSection => {
    const state = kindState(kind, parties);
    return {
      id,
      label: KIND_WORDS[kind].title,
      state,
      href:
        state === 'not-started' && noRoomFor(kind, parties ?? []) === null
          ? edit(`related-parties/${KIND_WORDS[kind].path}/new`)
          : `${record}/related-parties`,
    };
  };
  const individual = isIndividual(member.memberType);
  const kin: DraftSection[] = [
    { ...ofKind('next-of-kin', 'NEXT_OF_KIN'), ...(individual ? {} : { optional: true }) },
    { ...ofKind('nominees', 'NOMINEE'), optional: true },
    { ...ofKind('beneficiaries', 'BENEFICIARY'), optional: true },
  ];
  const personal: DraftSection = {
    id: 'personal',
    label: 'Personal details',
    state: added(Boolean(member.person?.dateOfBirth)),
    href: edit('personal'),
  };
  const employment: DraftSection = {
    id: 'employment',
    label: 'Employment',
    state: employments === null ? 'unknown' : added(employments.length > 0),
    optional: true,
    // The first is added from here; the tab then holds them and the way to each.
    href: employments?.length === 0 ? edit('employment/new') : `${record}/employment`,
  };
  const signing: DraftSection = {
    id: 'signatories',
    label: 'Signatories',
    state:
      signatories === null
        ? 'unknown'
        : signatories.signatories.length === 0
          ? 'not-started'
          : signatories.satisfied
            ? 'added'
            : 'to-finish',
    href: signatories?.signatories.length === 0 ? edit('signatories/new') : `${record}/signatories`,
  };
  return [
    { id: 'name', label: 'Name and membership', state: 'added', href: edit('name') },
    ...(individual ? [personal] : []),
    {
      id: 'addresses',
      label: 'Addresses',
      state: added(member.addresses.length > 0),
      // Both at once the first time, then one at a time from their own tab.
      href: member.addresses.length > 0 ? `${record}/addresses` : edit('addresses'),
    },
    {
      id: 'identity',
      label: 'Identity and contacts',
      state: identifiers === null ? 'unknown' : added(identifiers.length > 0),
      // A joint member's numbers are the holders' own: it can hold an email address only.
      ...(member.memberType === 'JOINT' ? { optional: true } : {}),
      href: edit('identity'),
    },
    ...(individual ? [employment] : [signing]),
    ...(hasNextOfKin(member.memberType) ? kin : []),
    {
      id: 'documents',
      label: 'Documents',
      state: documents === null ? 'unknown' : added(documents.length > 0),
      // Which ones an institution needs is its regulator's to say, and nothing publishes it yet.
      optional: true,
      href: documents?.length === 0 ? edit('documents/new') : `${record}/documents`,
    },
  ];
}

/** The section the author's main button opens. Addresses never hold an application up, since we
 * don't know that they are needed, and nominees do only once there is one. */
export function nextDraftSection(sections: readonly DraftSection[]): DraftSection | null {
  return (
    sections.find(
      ({ id, state, optional }) =>
        state === 'to-finish' || (state === 'not-started' && !optional && id !== 'addresses'),
    ) ?? null
  );
}

/** What the way into a section says: `Add addresses`, `Edit nominees`. */
export function sectionAction({ label, state }: Pick<DraftSection, 'label' | 'state'>) {
  const verb = state === 'not-started' ? 'Add' : 'Edit';
  return { verb, full: `${verb} ${label.toLowerCase()}` };
}

/** Whether a record has the related people's tab. `read` is `null` for a type that always has it; a
 * group or a company, whose people the platform keeps too, has it where somebody is recorded, or
 * where that can't be told: the tab then says the read failed. */
export const showsRelatedParties = (
  read: { ok: true; value: { parties: readonly unknown[] } } | { ok: false } | null,
): boolean => read === null || !read.ok || read.value.parties.length > 0;

/** The list a record goes back to: the register for an admitted member, else the applications. */
export function recordBack(status: string): { href: string; label: string } {
  return REGISTER_STATUSES.some((known) => known === status)
    ? { href: registerHref(status), label: 'Back to the register' }
    : { href: APPLICATIONS_PATH, label: 'Back to applications' };
}

/** What the one name of a joint, group or corporate member is. */
export function entityNameHelp(memberType: string): string {
  if (memberType === 'JOINT')
    return 'What the joint account is called, such as the names of its holders.';
  return memberType === 'CORPORATE'
    ? 'The name on its registration certificate.'
    : 'The name the group is registered or known under.';
}
