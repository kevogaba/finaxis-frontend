import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import type { StatusTone } from '@/components/data-display/status-chip';
import { compareAmounts, subtractAmounts } from '@/lib/accounting/money';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import type { Figure } from '../my-till/my-till-rules';
import { CHECKOFF_APPROVE, viewsReceipts } from '../payments-permissions';
import { proposalActs } from '../proposal-acts';
import { explainFinding } from '../statements/statement-rules';
import { formatCash } from '../tills/till-rules';
import type { Cycle } from './cycle-contract';
import { cyclePath, makesLists, preparesCheckOff } from './cycle-rules';
import type {
  Difference,
  Remittance,
  RemittanceStatus,
  RemittanceSummary,
} from './remittance-contract';

export const newRemittancePath = (cycleId: string) => `${cyclePath(cycleId)}/files/new`;
export const remittancePath = (cycleId: string, remittanceId: string) =>
  `${cyclePath(cycleId)}/files/${remittanceId}`;
export const joinPaymentPath = (cycleId: string, remittanceId: string) =>
  `${remittancePath(cycleId, remittanceId)}/payment`;

export const REMITTANCE_LABELS: Record<RemittanceStatus, string> = {
  UPLOADED: 'Reading the file',
  REFUSED: 'Not accepted',
  READ: 'Waiting for the payment',
  PENDING: 'To decide',
  APPROVED: 'Crediting members',
  CREDITED: 'Members credited',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};
export const REMITTANCE_TONES: Record<RemittanceStatus, StatusTone> = {
  UPLOADED: 'info',
  REFUSED: 'error',
  READ: 'warning',
  PENDING: 'warning',
  APPROVED: 'info',
  CREDITED: 'success',
  REJECTED: 'error',
  WITHDRAWN: 'default',
};

export const DIFFERENCE_LABELS: Record<Difference, string> = {
  NONE: 'As asked',
  SHORT: 'Deducted less',
  EXCESS: 'Deducted more',
  STOPPED: 'Not deducted',
  LEFT_EMPLOYMENT: 'Left the employer',
  UNKNOWN: 'Nobody we know',
};

const SAID_OTHERWISE: Readonly<Record<string, readonly [problem: string, remedy: string]>> = {
  FILE_UNREADABLE: [
    'It can’t be read as the layout says',
    'Check that it is the right file, and what the layout says of its format and characters.',
  ],
  TOO_MANY_LINES: ['The file has too many lines', 'A file takes at most 150,000 people.'],
  NOTHING_DEDUCTED: [
    'The file says that nothing was deducted from anybody',
    'Check that the layout reads the amounts from the right column.',
  ],
  PAYROLL_NUMBER_INVALID: [
    'The payroll number is missing or too long',
    'Ask the employer for one line for each person.',
  ],
  AMOUNT_INVALID: ['The amount can’t be read', 'Compare how amounts are written with the layout.'],
};

export const explainRemittanceFinding = (
  code: string,
): readonly [problem: string, remedy: string] => SAID_OTHERWISE[code] ?? explainFinding(code);

const UNFINISHED: ReadonlySet<RemittanceStatus> = new Set([
  'UPLOADED',
  'READ',
  'PENDING',
  'APPROVED',
]);
/** Until a file is finished the month takes no other, no new list, and isn't closed. */
export const isUnfinished = ({ status }: Pick<Remittance, 'status'>): boolean =>
  UNFINISHED.has(status);

const TAKES_FILES: ReadonlySet<Cycle['status']> = new Set(['SCHEDULED', 'REMITTED', 'RECONCILED']);

/** Whether this person imports a file for the month. `latest` is the newest file it has. A file takes
 * a layout, read with the bank accounts, as a list does. */
export const importsRemittances = (
  { status }: Pick<Cycle, 'status'>,
  latest: Pick<Remittance, 'status'> | undefined,
  holder: PermissionHolder,
): boolean =>
  makesLists(holder) && TAKES_FILES.has(status) && (latest === undefined || !isUnfinished(latest));

/** The payment is one of the employer's receipts, so whoever names it must see them. */
export const joinsPayments = (holder: PermissionHolder): boolean =>
  preparesCheckOff(holder) && viewsReceipts(holder);

export type RemittanceAct = 'join' | 'approve' | 'reject' | 'withdraw' | 'resume';

/** What this person can do with a file, and why not where they had a part in it. */
export function remittanceActs(
  { status, submittedBy }: Pick<Remittance, 'status' | 'submittedBy'>,
  callerId: string,
  holder: PermissionHolder,
  secondPerson: SwitchState,
): { acts: RemittanceAct[]; note?: string } {
  const prepares = preparesCheckOff(holder);
  if (status === 'READ') {
    if (!prepares) return { acts: [] };
    return joinsPayments(holder)
      ? {
          acts: ['join', 'withdraw'],
          note: 'Nobody is credited until this file is joined to the employer’s payment.',
        }
      : {
          acts: ['withdraw'],
          note: 'Somebody who can see receipts must join this file to the employer’s payment.',
        };
  }
  if (status === 'PENDING' && submittedBy !== null) {
    return proposalActs({
      proposedBy: submittedBy,
      callerId,
      decides: canAllTenantWide(holder, withViews([CHECKOFF_APPROVE])),
      proposes: prepares,
      secondPerson,
      subject: 'who stays unpaid',
    });
  }
  return { acts: status === 'APPROVED' && prepares ? ['resume'] : [] };
}

const people = (count: number) =>
  `${count.toLocaleString('en')} ${count === 1 ? 'person' : 'people'}`;

/** What the file comes to, in a few figures. */
export function remittanceFigures(
  { status, amount, unpaidAmount, unpaidCount, lineCount, currencyCode, receiptId }: Remittance,
  { toCredit, credited }: Pick<RemittanceSummary, 'toCredit' | 'credited'>,
): Figure[] {
  if (amount === null) return [];
  const file: Figure = {
    id: 'file',
    label: 'Their file says',
    amount: formatCash(amount, currencyCode),
    caption: `${(lineCount ?? 0).toLocaleString('en')} ${lineCount === 1 ? 'line' : 'lines'}`,
  };
  if (receiptId === null) return [file];
  const crediting = status === 'APPROVED' || status === 'CREDITED';
  return [
    file,
    {
      id: 'paid',
      label: 'They paid',
      amount: formatCash(subtractAmounts(amount, unpaidAmount), currencyCode),
      caption: crediting
        ? `${credited.toLocaleString('en')} of ${people(toCredit)} credited`
        : `For ${people(toCredit)}`,
    },
    {
      id: 'unpaid',
      label: 'Not paid',
      amount: formatCash(unpaidAmount, currencyCode),
      caption:
        compareAmounts(unpaidAmount, '0') === 0
          ? 'The payment covers the whole file'
          : people(unpaidCount),
    },
  ];
}
