import { humanizeEnum } from '@/components/data-display/status-chip';
import type { MemberIdentifier } from '../record/member-record-contract';

/** The one document that proves each number (`IdentifierType.provingDocument`). */
const PROOFS: Readonly<Record<string, string>> = {
  NATIONAL_ID: 'NATIONAL_ID_CARD',
  PASSPORT: 'PASSPORT',
  TAX_ID: 'TAX_CERTIFICATE',
  REGISTRATION_NUMBER: 'REGISTRATION_CERTIFICATE',
};

/** `null` for a phone number and an email address, which no document proves. */
export const proofOf = (type: string): string | null => PROOFS[type] ?? null;

export const documentLabel = (document: string) =>
  document === 'NATIONAL_ID_CARD' ? 'National ID card' : humanizeEnum(document);

/** Whether a number still has to be verified before an application can be decided. */
export const needsCheck = ({
  type,
  verificationStatus,
}: Pick<MemberIdentifier, 'type' | 'verificationStatus'>) =>
  proofOf(type) !== null && verificationStatus !== 'VERIFIED';

const SOURCES: Readonly<Record<string, string>> = { MANUAL: 'By hand', NIDA: 'NIDA', IPRS: 'IPRS' };

/** How a check was made, and why it was by hand where the pack names a register. */
export function checkSource(source: string, fallbackReason: string | null): string {
  const how = SOURCES[source] ?? humanizeEnum(source);
  return fallbackReason === 'SOURCE_NOT_CONFIGURED'
    ? `${how}: the register the regulations name is not connected`
    : how;
}
