import { humanizeEnum } from '@/components/data-display/status-chip';

/** A member's type in words; the four the platform has read as they do in the by-laws. */
export const memberTypeLabel = (type: string): string => humanizeEnum(type);

/** Says what a branch-scoped reader is shown (BG-03): its count is then not the society's. */
export const SCOPED_MEMBERS_NOTE = 'Only members of branches you can view are shown.';

export interface MemberNoun {
  one: string;
  many: string;
}
export const MEMBERS: MemberNoun = { one: 'member', many: 'members' };
export const DRAFTS: MemberNoun = { one: 'draft', many: 'drafts' };

export function countLabel(total: number, noun: MemberNoun, scoped: boolean): string {
  const count = `${total} ${total === 1 ? noun.one : noun.many}`;
  return scoped ? `${count} you can view` : count;
}

/** One person: the only type with personal details and an employer. */
export const isIndividual = (type: string): boolean => type === 'INDIVIDUAL';

/** A group or a company is not a person, so nobody is its next of kin. */
export const hasNextOfKin = (type: string): boolean => type !== 'GROUP' && type !== 'CORPORATE';
