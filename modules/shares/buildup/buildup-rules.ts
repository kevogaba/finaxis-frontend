import type { ShareArrears } from './buildup-contract';

export const BEHIND_PATH = '/shares/behind';

export const SCOPED_ARREARS_NOTE = 'Only members of branches you can view are shown.';

/** What the date missed asked for. A milestone this app doesn't know yet reads as the plain fact. */
export const milestoneText = ({ milestone }: Pick<ShareArrears, 'milestone'>): string => {
  if (milestone === 'INITIAL') return 'The first part';
  return milestone === 'FULL' ? 'The full minimum' : 'An amount due';
};
