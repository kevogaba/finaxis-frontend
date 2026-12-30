import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import type { StatusTone } from '@/components/data-display/status-chip';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { formatBusinessDate } from '@/lib/format';
import type { Figure } from '../my-till/my-till-rules';
import {
  STATEMENT_IMPORT,
  viewsSettlementAccounts,
  viewsStatements,
} from '../payments-permissions';
import type { LineResult, Statement, StatementStatus } from './statement-contract';

export const STATEMENTS_PATH = '/payments/statements';
export const statementPath = (statementId: string) => `${STATEMENTS_PATH}/${statementId}`;
export const NEW_STATEMENT_PATH = `${STATEMENTS_PATH}/new`;

export const STATEMENT_STATUS_LABELS: Record<StatementStatus, string> = {
  UPLOADED: 'Being read',
  PARSED: 'Lines to look at',
  MATCHED: 'All settled',
  REFUSED: 'Not accepted',
};
export const STATEMENT_TONES: Record<StatementStatus, StatusTone> = {
  UPLOADED: 'info',
  PARSED: 'warning',
  MATCHED: 'success',
  REFUSED: 'error',
};

export const LINE_RESULT_LABELS: Record<LineResult, string> = {
  UNMATCHED: 'To look at',
  MATCHED: 'In our records',
  CREATED_RECEIPT: 'Made a receipt',
  EXPLAINED: 'Explained by a journal',
  IGNORED: 'Needs nothing',
};
export const LINE_TONES: Record<LineResult, StatusTone> = {
  UNMATCHED: 'warning',
  MATCHED: 'success',
  CREATED_RECEIPT: 'success',
  EXPLAINED: 'default',
  IGNORED: 'default',
};

/** The form offers the accounts, so importing needs a view of them too. */
export const importsStatements = (holder: PermissionHolder): boolean =>
  viewsStatements(holder) &&
  viewsSettlementAccounts(holder) &&
  canTenantWide(holder, STATEMENT_IMPORT);
/** Comparing a statement with the books again names no account. */
export const matchesStatements = (holder: PermissionHolder): boolean =>
  viewsStatements(holder) && canTenantWide(holder, STATEMENT_IMPORT);

/** The days of a statement: one, or the first and the last. */
export const periodOf = ({ from, to }: Pick<Statement, 'from' | 'to'>): string =>
  from === to
    ? formatBusinessDate(from, 'short')
    : `${formatBusinessDate(from, 'short')} to ${formatBusinessDate(to, 'short')}`;

/** What is wrong with a line, and what to do about it (`StatementFindingCode`). */
const FINDINGS: Readonly<Record<string, readonly [problem: string, remedy: string]>> = {
  FILE_UNREADABLE: [
    'It can’t be read as the account’s layout says',
    'Check that it is the right file, and what the layout says of its format and characters.',
  ],
  TOO_MANY_LINES: ['The file has too many lines', 'Import a shorter period at a time.'],
  COLUMN_MISSING: [
    'A column of the layout isn’t in the file, or is there twice',
    'Compare the line of headings with the layout.',
  ],
  LINE_TOO_SHORT: ['The line has too few columns', 'Compare the line with the layout.'],
  DATE_INVALID: ['The date can’t be read', 'Compare how the date is written with the layout.'],
  AMOUNT_INVALID: [
    'The amount can’t be read',
    'Compare how amounts are written with the layout. Money goes in or out, never both on one line.',
  ],
  DIRECTION_INVALID: [
    'Nothing says whether the money came in or went out',
    'Check the words the layout gives for money in and money out.',
  ],
  REFERENCE_TOO_LONG: [
    'The reference is longer than 100 characters',
    'Check that the layout reads the reference from the right column.',
  ],
  CURRENCY_OTHER: [
    'It is in another currency than the account',
    'Choose the account the statement is of.',
  ],
  ACCOUNTS_MIXED: [
    'The file holds statements of more than one account',
    'Export one account at a time.',
  ],
  OUTSIDE_PERIOD: [
    'It was booked outside the days you gave',
    'Give the first and last day the file covers.',
  ],
};
export const explainFinding = (code: string): readonly [problem: string, remedy: string] =>
  FINDINGS[code] ?? ['This line can’t be read', 'Compare it with the account’s layout.'];

/** The most findings the platform lists of one file. */
export const MAX_FINDINGS = 100;

const plural = (count: number, one: string, many: string) =>
  `${count.toLocaleString('en')} ${count === 1 ? one : many}`;

/** What became of the lines of a file, in four figures. */
export function lineFigures(
  { lineCount, newLineCount }: Pick<Statement, 'lineCount' | 'newLineCount'>,
  counts: Readonly<Record<LineResult, number>>,
): Figure[] {
  const all = lineCount ?? 0;
  const before = all - (newLineCount ?? all);
  return [
    {
      id: 'lines',
      label: 'Lines',
      amount: all.toLocaleString('en'),
      caption:
        before > 0
          ? `${plural(before, 'was', 'were')} in an earlier file`
          : 'None was in an earlier file',
    },
    {
      id: 'recorded',
      label: 'In our records',
      amount: (counts.MATCHED + counts.EXPLAINED).toLocaleString('en'),
      caption: `${plural(counts.EXPLAINED, 'is', 'are')} explained by a journal`,
    },
    {
      id: 'receipts',
      label: 'New receipts made',
      amount: counts.CREATED_RECEIPT.toLocaleString('en'),
      caption: 'For the member whose number was given, or as unidentified money',
    },
    {
      id: 'open',
      label: 'To look at',
      amount: counts.UNMATCHED.toLocaleString('en'),
      caption:
        counts.IGNORED > 0
          ? `${plural(counts.IGNORED, 'other needs', 'others need')} nothing`
          : counts.UNMATCHED === 0
            ? 'Every line is settled'
            : 'Nothing explains them yet',
    },
  ];
}

export type AccountStatement = Pick<Statement, 'status' | 'from' | 'to'>;

/** How far an account's statements go: the last day any of them covers, and whether today is covered,
 * which is what the platform asks before the day ends. */
export function coverageOf(
  statements: readonly AccountStatement[],
  today: string,
): { upTo: string | null; coversToday: boolean } {
  const read = statements.filter(({ status }) => status === 'PARSED' || status === 'MATCHED');
  const [latest] = [...read].sort((a, b) => fromWireDate(b.to).localeCompare(fromWireDate(a.to)));
  return {
    upTo: latest?.to ?? null,
    coversToday: read.some(
      ({ from, to }) => fromWireDate(from) <= today && today <= fromWireDate(to),
    ),
  };
}
