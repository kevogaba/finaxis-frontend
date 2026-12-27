import { canAllAtBranch, type PermissionHolder } from '@/auth/permissions';
import { humanizeEnum } from '@/components/data-display/status-chip';
import type { SelectOption } from '@/lib/countries';
import { isIndividual } from '../register/member-rules';
import { MEMBER_DOCUMENT_VIEW } from '../members-permissions';
import type { MemberDocument } from './documents-contract';

/** What can be added to an application. The platform keeps a death record and a signed form for
 * later steps, and refuses them here. */
const DOCUMENTS = {
  PHOTO: 'Photo',
  SIGNATURE: 'Signature',
  ID_SCAN: 'Identity document',
  PROOF_OF_PAYMENT: 'Proof of payment',
  REGISTRATION_CERTIFICATE: 'Registration certificate',
  MANDATE: 'Signing mandate',
  ADMISSION_PERMISSION: 'Permission to join',
} as const;
export type DocumentType = keyof typeof DOCUMENTS;
export const DOCUMENT_TYPES = Object.keys(DOCUMENTS) as DocumentType[];

const knownType = (type: string): DocumentType | undefined =>
  DOCUMENT_TYPES.find((known) => known === type);

export function documentLabel(type: string): string {
  const known = knownType(type);
  return known ? DOCUMENTS[known] : humanizeEnum(type);
}

/** There is one photo and one signature: a new one takes the place of the one before. */
export const replacesDocument = (type: string) => type === 'PHOTO' || type === 'SIGNATURE';

/** Whether a type can have a last day. The platform takes one for every type. */
export const documentExpires = (type: string) =>
  type === 'ID_SCAN' || type === 'REGISTRATION_CERTIFICATE' || type === 'MANDATE';

/** Whether anything beside the file itself can be changed. */
export const documentHasDetails = (document: Pick<MemberDocument, 'type' | 'expiresOn'>) =>
  documentExpires(document.type) ||
  document.type === 'PROOF_OF_PAYMENT' ||
  document.expiresOn !== null;

const MAX_OF_A_TYPE = 5;

/** What only a group or a company has: its registration, and the permission it needs to join. */
const REGISTERED_ONLY: readonly DocumentType[] = [
  'REGISTRATION_CERTIFICATE',
  'ADMISSION_PERMISSION',
];

/** The types an application can take one more of. */
export function documentTypeOptions(
  memberType: string,
  stored: readonly Pick<MemberDocument, 'type'>[],
): SelectOption[] {
  const registered = !isIndividual(memberType) && memberType !== 'JOINT';
  return DOCUMENT_TYPES.filter(
    (type) =>
      (registered || !REGISTERED_ONLY.includes(type)) &&
      (replacesDocument(type) ||
        stored.filter((document) => document.type === type).length < MAX_OF_A_TYPE),
  ).map((value) => ({ value, label: DOCUMENTS[value] }));
}

/** What a refused download means, by the platform's code. */
export const DOCUMENT_REFUSALS = {
  forbidden: "You don't have access to this document.",
  resource_not_found: 'This document was replaced or removed. Reload the page.',
  'document_store.integrity_failed': 'The stored file is damaged. Ask your administrator.',
};

/** Whether this person holds what opening anything but a photo or a signature needs. */
export const holdsDocumentView = (holder: PermissionHolder, homeBranchId: string) =>
  canAllAtBranch(holder, [MEMBER_DOCUMENT_VIEW], homeBranchId);

/** The same entry twice needs telling apart in a button's name: the date it was added does it. */
export const documentName = (
  document: Pick<MemberDocument, 'type'>,
  stored: readonly Pick<MemberDocument, 'type'>[],
  added: string,
): string => {
  const label = documentLabel(document.type);
  return stored.filter(({ type }) => type === document.type).length > 1
    ? `${label} added ${added}`
    : label;
};

/** Whether this person may open a file: what the platform says of it, or what their role gives. */
export const opensDocument = (
  { type, mayOpen }: Pick<MemberDocument, 'type' | 'mayOpen'>,
  opensAll: boolean,
) => mayOpen ?? (opensAll || replacesDocument(type));

const KINDS: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'JPEG image',
  'image/png': 'PNG image',
};
const KILOBYTE = 1024;

/** What a download will be, such as "PDF, 340 KB"; `null` where the platform doesn't say. */
export function fileSummary({
  contentType,
  sizeBytes,
}: Pick<MemberDocument, 'contentType' | 'sizeBytes'>): string | null {
  const kind = contentType === null ? null : (KINDS[contentType] ?? null);
  const kilobytes = sizeBytes === null ? 0 : Math.max(1, Math.round(sizeBytes / KILOBYTE));
  const size =
    sizeBytes === null
      ? null
      : kilobytes < KILOBYTE
        ? `${kilobytes} KB`
        : `${(sizeBytes / KILOBYTE / KILOBYTE).toFixed(1)} MB`;
  return [kind, size].filter(Boolean).join(', ') || null;
}
