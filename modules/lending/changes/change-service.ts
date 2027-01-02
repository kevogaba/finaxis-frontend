import 'server-only';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { compareAmounts } from '@/lib/accounting/money';
import { load } from '@/lib/api/load';
import { applyOptions } from '../applications/application-service';
import type { LoanOnForm } from '../applications/components/application-fields';
import type { Loan } from '../loans/loan-contract';
import { reschedules, roundedMoney } from '../loans/loan-rules';
import type { LoanVersion } from '../products/loan-product-contract';
import { getLoanVersion } from '../products/loan-product-service';
import { toCover, type ChangeKind } from './change-rules';

export interface ChangeOption extends LoanOnForm {
  productId: string;
  name: string;
}

/** More than any loan: the platform has no upper bound for what is already owed. */
const NO_LIMIT = '9'.repeat(17);

/** What the form takes for other payments of the same loan: its own rules, without the product's
 * amounts. An estimate works only at the interest of those rules. */
export const ownTerms = (kind: ChangeKind, loan: Loan, version: LoanVersion): LoanOnForm => ({
  versionId: compareAmounts(loan.annualRate, version.rules.annualRate) === 0 ? version.id : null,
  currencyCode: loan.currencyCode,
  rules: {
    amountMin: toCover(kind, loan),
    amountMax: NO_LIMIT,
    instalmentsMin: 1,
    instalmentsMax: version.rules.instalmentsMax,
  },
  amountHelp: `No less than what is owed: ${roundedMoney(toCover(kind, loan), loan.currencyCode)} today.`,
  amountFixed: kind === 'RESCHEDULE',
});

/** What can be asked for to change a loan, or why nothing can. */
export async function changeOptions(
  kind: ChangeKind,
  loan: Loan,
  holder: PermissionHolder,
): Promise<{ options: readonly ChangeOption[]; note: string | null }> {
  if (!reschedules(kind)) {
    const { options, note } = await applyOptions(holder);
    const fitting = options.filter(
      ({ productId, rules }) =>
        rules.topUpAllowed && (productId === loan.productId) === (kind === 'TOP_UP'),
    );
    return {
      options: fitting,
      note:
        fitting.length > 0 || options.length === 0
          ? note
          : kind === 'TOP_UP'
            ? 'The rules of this kind of loan don’t let it pay an earlier loan off.'
            : 'No other kind of loan may pay an earlier loan off.',
    };
  }
  const version = canTenantWide(holder, 'loan_product.view')
    ? await load(getLoanVersion(loan.productVersionId))
    : null;
  return version?.ok
    ? {
        options: [
          {
            productId: loan.productId,
            name: loan.productName,
            ...ownTerms(kind, loan, version.value),
          },
        ],
        note: null,
      }
    : {
        options: [],
        note: 'The rules of this loan can’t be read. Writing a change down needs the permission to view loan products.',
      };
}
