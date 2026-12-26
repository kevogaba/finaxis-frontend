import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import { formatAmount, trimToMinorUnit } from '@/lib/accounting/money';
import {
  isMaker,
  makerGate,
  type SwitchState,
} from '@/modules/administration/approvals/maker-checker';
import { SHARE_PRODUCT_APPROVE, SHARE_PRODUCT_PROPOSE } from '../shares-permissions';
import type { ShareClass, ShareTerms } from './share-product-contract';

export const PRODUCTS_PATH = '/shares/products';
export const productPath = (productId: string) => `${PRODUCTS_PATH}/${productId}`;
export const termsPath = (productId: string, versionId: string) =>
  `${productPath(productId)}/terms/${versionId}`;

export const SHARE_CLASS_LABELS: Record<ShareClass, string> = {
  COMPULSORY: 'Compulsory',
  VOLUNTARY: 'Voluntary',
};

/** Said wherever terms are written or read, instead of a choice nobody has. */
export const NEVER_PAID_BACK =
  'Shares are never paid back. A member who leaves transfers them to another member, or uses them to pay a loan.';

export const formatShareAmount = (amount: string, currencyCode: string): string =>
  formatAmount(trimToMinorUnit(amount, currencyCode), currencyCode, 'en-GB', 'code');

const yesNo = (value: boolean) => (value ? 'Yes' : 'No');

/** The terms in one wording for the product, a version and what a version changes. */
export function termItems(
  terms: ShareTerms,
  mappingSetName: string,
): { label: string; value: string }[] {
  return [
    { label: 'Price of one share', value: formatShareAmount(terms.parValue, terms.currencyCode) },
    {
      label: 'Least a member holds',
      value: formatShareAmount(terms.minimumPaid, terms.currencyCode),
    },
    { label: 'Can be transferred', value: yesNo(terms.transferable) },
    { label: 'Can pay an unpaid loan', value: yesNo(terms.seizableOnDefault) },
    { label: 'Account mapping set', value: mappingSetName },
  ];
}

export interface TermChange {
  label: string;
  before: string;
  after: string;
}

/** What approving `proposed` changes in `current`. */
export function termChanges(
  current: ShareTerms,
  proposed: ShareTerms,
  mappingSetName: (id: string) => string,
): TermChange[] {
  const before = termItems(current, mappingSetName(current.mappingSetId));
  return termItems(proposed, mappingSetName(proposed.mappingSetId))
    .map(({ label, value }, index) => ({ label, before: before[index]?.value ?? '', after: value }))
    .filter((row) => row.before !== row.after);
}

/** The approved terms and those waiting for a second person: the platform keeps at most one each. */
export function currentTerms(versions: readonly ShareTerms[]): {
  approved: ShareTerms | null;
  pending: ShareTerms | null;
} {
  const latest = (status: ShareTerms['status']) =>
    versions.find((version) => version.status === status) ?? null;
  return { approved: latest('APPROVED'), pending: latest('PENDING') };
}

export const proposesShareProducts = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews([SHARE_PRODUCT_PROPOSE]));
const decidesShareProducts = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews([SHARE_PRODUCT_APPROVE]));

export type TermsAct = 'approve' | 'reject' | 'withdraw';

/**
 * What this person can do to a version now, and why its proposer can't do it all. The proposer
 * withdraws and never rejects; they approve only while the institution has the second person
 * switched off (`secondPerson`). Where that can't be read, the platform's refusal explains.
 */
export function termsActs(
  terms: Pick<ShareTerms, 'status' | 'proposedBy'>,
  callerId: string,
  holder: PermissionHolder,
  secondPerson: SwitchState,
): { acts: TermsAct[]; note?: string } {
  if (terms.status !== 'PENDING') return { acts: [] };
  const decides = decidesShareProducts(holder);
  if (!isMaker([terms.proposedBy], callerId)) {
    return { acts: decides ? ['approve', 'reject'] : [] };
  }
  const gate = makerGate({
    makerIds: [terms.proposedBy],
    callerId,
    switchState: secondPerson,
  });
  const approves = decides && gate !== 'blocked';
  const proposes = proposesShareProducts(holder);
  return {
    acts: [
      ...(approves ? (['approve'] as const) : []),
      ...(proposes ? (['withdraw'] as const) : []),
    ],
    ...(gate === 'allowed-self-approval' && approves
      ? {
          note: 'You proposed these terms. Your institution lets you approve them yourself, and records it as a high-severity event.',
        }
      : !approves && (decides || proposes)
        ? { note: 'You proposed these terms, so someone else must approve them.' }
        : {}),
  };
}

/**
 * What is left to do while the approved terms can't be read: nobody approves a change they can't
 * see. Rejecting and withdrawing don't depend on it.
 */
export const withoutComparison = ({ acts, note }: ReturnType<typeof termsActs>) =>
  acts.includes('approve')
    ? {
        acts: acts.filter((act) => act !== 'approve'),
        note: "We couldn't read the terms approved now, so what changes can't be shown and these can't be approved yet. Reload the page to try again.",
      }
    : { acts, note };
