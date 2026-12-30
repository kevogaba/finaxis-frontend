import { compareAmounts } from '@/lib/accounting/money';
import type { ComparisonWords } from '@/modules/accounting/opening-balances/components/detail-comparison';
import type { DetailKind } from '@/modules/accounting/opening-balances/opening-detail-service';
import type { DepositFamily } from '../families';
import type { ProductType } from '../products/deposit-product-contract';
import type { DepositOpeningLine, ROLL_INSTRUCTIONS } from './deposit-opening-contract';

const batchPath = (batchId: string) => `/accounting/opening-balances/${batchId}`;

/** The family's tab of a batch. */
export const openingDepositsPath = (family: DepositFamily, batchId: string) =>
  `${batchPath(batchId)}/${family === 'savings' ? 'savings' : 'member-deposits'}`;

export const backToOpenings = (family: DepositFamily, batchId: string) => ({
  href: openingDepositsPath(family, batchId),
  label: family === 'savings' ? 'Back to the savings' : 'Back to the member deposits',
});

interface OpeningWords {
  /** The tab, and the list on it. */
  title: string;
  /** What the list holds, e.g. `What each member's deposits held by the opening date.` */
  description: string;
  /** The button that adds one, and the title of its page. */
  add: string;
  addTitle: string;
  load: string;
  /** What to do where the list is empty. */
  empty: string;
  /** The control account the batch's line is on. */
  kind: DetailKind;
  comparison: ComparisonWords;
  /** Where the batch has no such line and nobody has any. */
  nothing: { title: string; description: string };
}

export const OPENING_WORDS: Record<DepositFamily, OpeningWords> = {
  bosa: {
    title: 'Member deposits',
    description: "What each member's deposits (BOSA) held by the opening date.",
    add: 'Add member',
    addTitle: "Add member's deposits",
    load: 'Load member deposits',
    empty: 'Load a file, or add members one at a time.',
    kind: 'MEMBER_DEPOSITS',
    comparison: {
      title: 'Member deposits by branch',
      accounts: 'Accounts',
      members: "Members' deposits",
      line: 'Member deposits line',
    },
    nothing: {
      title: 'No member deposits in this batch',
      description: 'Leave this empty if the society has no member deposits to bring in.',
    },
  },
  savings: {
    title: 'Savings',
    description: "What each member's savings accounts (FOSA) held by the opening date.",
    add: 'Add account',
    addTitle: 'Add savings account',
    load: 'Load savings',
    empty: 'Load a file, or add accounts one at a time.',
    kind: 'SAVINGS_DEPOSITS',
    comparison: {
      title: 'Savings by branch',
      accounts: 'Accounts',
      members: "Members' savings",
      line: 'Savings line',
    },
    nothing: {
      title: 'No savings in this batch',
      description: 'Leave this empty if the society has no savings accounts to bring in.',
    },
  },
};

/** The interest savings accounts were owed, which has a line of its own in the batch. */
export const INTEREST_WORDS: ComparisonWords = {
  title: 'Interest owed on savings by branch',
  accounts: null,
  members: 'Interest owed to members',
  line: 'Interest owed line',
};

/** What is said about a line's fixed or call period: which it has, or that nobody here can tell. */
export type TermKind = 'FIXED' | 'CALL' | 'NONE' | 'UNKNOWN';

export const termKindOf = (type: ProductType | undefined): TermKind =>
  type === undefined ? 'UNKNOWN' : type === 'FIXED' || type === 'CALL' ? type : 'NONE';

/** The same, told by a line that is there already. */
export const termKindOfLine = ({ term }: Pick<DepositOpeningLine, 'term'>): TermKind =>
  term === null ? 'NONE' : term.maturesOn === null ? 'CALL' : 'FIXED';

export const ROLL_LABELS: Record<(typeof ROLL_INSTRUCTIONS)[number], string> = {
  ROLL_PRINCIPAL: 'Start again with the amount, and leave the interest on the account',
  ROLL_ALL: 'Start again with the amount and its interest',
};

/** Whether a stated percentage is one, from 0 to 100. */
export const isPercent = (value: string) =>
  /^\d{1,3}(\.\d{1,6})?$/.test(value) && compareAmounts(value, '100') !== 1;
