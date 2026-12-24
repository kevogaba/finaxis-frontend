import { humanizeEnum } from '@/components/data-display/status-chip';
import { sumAmounts, trimToFractionDigits } from '@/lib/accounting/money';
import { hrefWith } from '@/lib/api/query-string';
import { marketName } from '@/modules/administration/regulatory-profile/profile-rules';
import { REGISTER_STATUSES } from '../register/member-contract';
import type { MemberAddress, RelatedParty } from './member-record-contract';

/** The identifier types whose words are not their code's. */
const IDENTIFIER_LABELS: Readonly<Record<string, string>> = {
  NATIONAL_ID: 'National ID',
  TAX_ID: 'Tax number',
};

export function identifierTypeLabel(type: string): string {
  return IDENTIFIER_LABELS[type] ?? humanizeEnum(type);
}

/** Contacts: the platform has no check for them (`IdentifierType.verifiable`). */
const NEVER_CHECKED: ReadonlySet<string> = new Set(['PHONE', 'EMAIL']);

const CHECK_LABELS: Readonly<Record<string, string>> = {
  UNVERIFIED: 'Not checked',
  VERIFIED: 'Verified',
  FAILED: 'Not verified',
};

/** What an identity check found, or `null` for a contact, which is never checked. */
export function checkLabel(type: string, verificationStatus: string): string | null {
  if (NEVER_CHECKED.has(type)) return null;
  return CHECK_LABELS[verificationStatus] ?? humanizeEnum(verificationStatus);
}

/** An address as it is written on an envelope, without the parts nobody recorded. */
export function addressLines(address: MemberAddress): string[] {
  return [
    address.line1,
    address.line2,
    [address.locality, address.region, address.postalCode].filter(Boolean).join(', '),
    marketName(address.countryCode),
  ].filter((line): line is string => Boolean(line));
}

export function partiesOfKind(parties: readonly RelatedParty[], kind: string): RelatedParty[] {
  return parties.filter((party) => party.kind === kind);
}

/** The nominees' shares added up, as `100.00`: exact decimal text, never a float. */
export function nomineeShareTotal(parties: readonly RelatedParty[]): string {
  const shares = partiesOfKind(parties, 'NOMINEE').flatMap(
    (party) => party.allocationPercent ?? [],
  );
  return trimToFractionDigits(sumAmounts(shares), 2);
}

/** The Register at the member's own status, or as it opens for a status it does not list. */
export function registerHref(status: string): string {
  const listed = REGISTER_STATUSES.some((known) => known === status && known !== 'ACTIVE');
  return hrefWith('/members', new URLSearchParams(), { status: listed ? status : null });
}
