import { humanizeEnum } from '@/components/data-display/status-chip';

/** How many of a member's signatories have to sign (`MandateRule`). */
export const MANDATE_RULES = ['ANY_ONE', 'ANY_TWO', 'ALL'] as const;
export type MandateRule = (typeof MANDATE_RULES)[number];

const LABELS: Record<string, string> = {
  ANY_ONE: 'Any one signatory',
  ANY_TWO: 'Any two signatories',
  ALL: 'All signatories',
};

export const mandateLabel = (rule: string | null): string =>
  rule === null ? 'Not chosen' : (LABELS[rule] ?? humanizeEnum(rule));

/** A signatory of a branch the reader can't view has no name here. */
export const signatoryName = ({ displayName }: { displayName: string | null }): string =>
  displayName ?? 'A member of another branch';

/** How far the signatories are from being able to act, or `null` once they can. */
export function mandateShortfall(set: {
  required: number | null;
  counted: number;
  satisfied: boolean;
}): string | null {
  if (set.satisfied) return null;
  if (set.required === null) return 'Choose how many of them have to sign.';
  const { required, counted } = set;
  const needed = required === 1 ? '1 signatory is' : `${String(required)} signatories are`;
  return `At least ${needed} needed, and ${counted === 0 ? 'none' : String(counted)} can sign now. A person counts once they are an active or dormant member.`;
}
