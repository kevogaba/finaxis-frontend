import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { ACCOUNTS_PATH } from '@/modules/payments/accounts/settlement-account-rules';
import { CHECK_OFF_PATH } from '@/modules/payments/check-off/cycle-rules';
import { DIFFERENCES_PATH } from '@/modules/payments/differences/difference-rules';
import { PAYMENT_FILES_PATH } from '@/modules/payments/payment-files/payment-file-rules';
import {
  viewsCheckOff,
  viewsPaymentFiles,
  viewsReceipts,
  viewsSettlementAccounts,
  viewsStatements,
  viewsTills,
} from '@/modules/payments/payments-permissions';
import { STATEMENTS_PATH } from '@/modules/payments/statements/statement-rules';
import { TILLS_PATH } from '@/modules/payments/tills/till-rules';
import { TRANSFERS_PATH } from '@/modules/payments/transfers/transfer-rules';
import { UNIDENTIFIED_PATH } from '@/modules/payments/unidentified/unidentified-rules';

interface Place {
  href: string;
  label: string;
  opens: (holder: PermissionHolder) => boolean;
}

const TILLS: Place = { href: TILLS_PATH, label: 'Open tills', opens: viewsTills };
const journals = (status: string): Place => ({
  href: `/accounting/manual-journals?status=${status}`,
  label: 'Open the journals',
  opens: (holder) => canTenantWide(holder, 'journal.view'),
});

/** Where each check is settled. A check without an entry has no page that settles it. */
const PLACES: Partial<Record<string, Place>> = {
  manual_journals_pending_approval: journals('PENDING_APPROVAL'),
  manual_journals_draft: journals('DRAFT'),
  next_business_date_period_open: {
    href: '/accounting/fiscal',
    label: 'Open the fiscal calendar',
    opens: (holder) => canTenantWide(holder, 'fiscal_period.view'),
  },
  tills_closed: TILLS,
  vaults_closed: TILLS,
  till_variances_decided: TILLS,
  till_cash_returned: TILLS,
  cash_transfers_decided: { href: TRANSFERS_PATH, label: 'Open movements', opens: viewsTills },
  payout_batches_decided: {
    href: PAYMENT_FILES_PATH,
    label: 'Open payment files',
    opens: viewsPaymentFiles,
  },
  checkoff_credited: { href: CHECK_OFF_PATH, label: 'Open check-off', opens: viewsCheckOff },
  statements_imported: { href: STATEMENTS_PATH, label: 'Open statements', opens: viewsStatements },
  suspense_resolved: {
    href: UNIDENTIFIED_PATH,
    label: 'Open unidentified money',
    opens: viewsReceipts,
  },
  reconciliation_resolved: {
    href: DIFFERENCES_PATH,
    label: 'Open differences',
    opens: viewsStatements,
  },
  floats_within_limits: {
    href: ACCOUNTS_PATH,
    label: 'Open bank accounts',
    opens: viewsSettlementAccounts,
  },
};

/** The page where a check is settled, for a reader who may open it. */
export function whereToSettle(
  code: string,
  holder: PermissionHolder,
): { href: string; label: string } | null {
  const place = PLACES[code];
  return place?.opens(holder) ? { href: place.href, label: place.label } : null;
}
