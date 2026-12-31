import type { ComparisonWords } from '@/modules/accounting/opening-balances/components/detail-comparison';

export const openingSharesPath = (batchId: string) =>
  `/accounting/opening-balances/${batchId}/member-shares`;
/** Back from the pages that change the members' shares. */
export const backToShares = (batchId: string) => ({
  href: openingSharesPath(batchId),
  label: "Back to the members' shares",
});

export const SHARES_WORDS: ComparisonWords = {
  title: 'Share capital by branch',
  accounts: 'Share accounts',
  members: "Members' shares",
  line: 'Share capital line',
};
