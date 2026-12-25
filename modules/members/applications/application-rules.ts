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
import { languageName } from '@/modules/administration/regulatory-profile/profile-rules';
import type {
  Employment,
  MemberIdentifier,
  MemberRecord,
  RelatedParty,
} from '../record/member-record-contract';
import { registerHref } from '../record/member-record-rules';
import { REGISTER_STATUSES } from '../register/member-contract';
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
  if (member.displayName === ERASED_NAME) return 'erased';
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
 * what is still missing (MG-1), so a section is "Added" by the design's own rule.
 */
export function draftSections(
  member: Pick<MemberRecord, 'id' | 'person' | 'addresses'>,
  identifiers: readonly MemberIdentifier[] | null,
  parties: readonly RelatedParty[] | null,
  employments: readonly Employment[] | null,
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
  return [
    { id: 'name', label: 'Name and membership', state: 'added', href: edit('name') },
    {
      id: 'personal',
      label: 'Personal details',
      state: added(Boolean(member.person?.dateOfBirth)),
      href: edit('personal'),
    },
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
      href: edit('identity'),
    },
    {
      id: 'employment',
      label: 'Employment',
      state: employments === null ? 'unknown' : added(employments.length > 0),
      optional: true,
      // The first is added from here; the tab then holds them and the way to each.
      href: employments?.length === 0 ? edit('employment/new') : `${record}/employment`,
    },
    ofKind('next-of-kin', 'NEXT_OF_KIN'),
    { ...ofKind('nominees', 'NOMINEE'), optional: true },
    { ...ofKind('beneficiaries', 'BENEFICIARY'), optional: true },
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

/** The list a record goes back to: the register for an admitted member, else the applications. */
export function recordBack(status: string): { href: string; label: string } {
  return REGISTER_STATUSES.some((known) => known === status)
    ? { href: registerHref(status), label: 'Back to the register' }
    : { href: APPLICATIONS_PATH, label: 'Back to applications' };
}
