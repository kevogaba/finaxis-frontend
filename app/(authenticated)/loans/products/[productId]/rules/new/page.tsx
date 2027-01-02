import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder, type PermissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { RecordProblemPage } from '@/components/data-display/record-problem';
import { PageHeader } from '@/components/shell/page-header';
import { trimTrailingZeros } from '@/lib/accounting/money';
import { load } from '@/lib/api/load';
import { formatBusinessDate } from '@/lib/format';
import { latestBylawVersion } from '@/modules/administration/bylaws/bylaw-service';
import { readReceiptsOnly } from '@/modules/administration/settings/settings-service';
import { ReceiptsNeeded } from '@/modules/deposits/products/components/receipts-needed';
import {
  LoanRulesForm,
  type BylawNotes,
} from '@/modules/lending/products/components/loan-rules-form';
import { formatMoney, proposesProducts } from '@/modules/lending/products/loan-product-rules';
import { rulesDefaults } from '@/modules/lending/products/loan-product-schemas';
import {
  getCurrentRules,
  getLoanProduct,
  policyOptions,
} from '@/modules/lending/products/loan-product-service';
import { mappingSetOptions } from '@/modules/shares/products/share-product-service';

export const metadata: Metadata = { title: 'Propose loan rules' };

const EYEBROW = 'Loans · Products';

/** What the approved by-laws say of each check, for a reader of them. Nothing is said when they can't
 * be read: the platform holds the rules to them either way. */
async function bylawNotes(holder: PermissionHolder): Promise<BylawNotes> {
  if (!canTenantWide(holder, 'bylaw.view')) return {};
  const read = await load(latestBylawVersion('APPROVED'));
  const values = read.ok ? read.value?.parameters : undefined;
  if (values === undefined) return {};
  const {
    loanDepositMultiple: multiple,
    loanMinimumNetPayPercent: netPay,
    loanMinimumMembershipMonths: months,
    loanMinimumShareCapital: shares,
  } = values;
  return {
    ...(multiple === null
      ? {}
      : { depositMultiple: `Your by-laws: at most ${trimTrailingZeros(multiple)}.` }),
    ...(netPay === null
      ? {}
      : { netPayPercent: `Your by-laws: at least ${trimTrailingZeros(netPay)}%.` }),
    ...(months === null ? {} : { tenureMonths: `Your by-laws: at least ${months}.` }),
    ...(shares === null
      ? {}
      : {
          minimumShares: `Your by-laws: at least ${formatMoney(shares.amount, shares.currency)}.`,
        }),
  };
}

interface NewLoanRulesPageProps {
  params: Promise<{ productId: string }>;
}

export default async function NewLoanRulesPage({ params }: NewLoanRulesPageProps) {
  const { productId } = await params;
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!proposesProducts(holder)) {
    return (
      <RecordProblemPage
        eyebrow={EYEBROW}
        title="Set rules"
        problem={null}
        description="Your role doesn't let you propose rules for loan products."
      />
    );
  }
  const [product, current, mappingSets, policies, receiptsOnly] = await Promise.all([
    load(getLoanProduct(productId)),
    load(getCurrentRules(productId)),
    mappingSetOptions(holder),
    policyOptions(holder),
    readReceiptsOnly(holder),
  ]);
  if (!product.ok) {
    return <RecordProblemPage eyebrow={EYEBROW} title="Product" problem={product.problem} />;
  }
  const { name } = product.value;
  const approved = current.ok ? current.value.approved : null;
  // New rules follow the last approved ones, which the product's page may not show as in force yet.
  const startsFrom =
    approved !== null && approved.id !== product.value.inForceId
      ? ` This form starts from version ${approved.versionNumber}, which is approved and applies from ${formatBusinessDate(approved.effectiveFrom, 'short')}.`
      : '';
  const page = (content: ReactNode) => (
    <>
      <PageHeader
        eyebrow={`Loans · ${name}`}
        title={approved ? 'Propose new rules' : 'Set rules'}
        description={`Someone else approves these rules before they apply. Running loans and offers already made keep the rules they have.${startsFrom}`}
      />
      {content}
    </>
  );
  const empty = (title: string, description: string) =>
    page(
      <Paper>
        <EmptyState title={title} description={description} />
      </Paper>,
    );
  if (!current.ok) {
    return page(
      <Paper>
        <ErrorState problem={current.problem} />
      </Paper>,
    );
  }
  if (current.value.pending !== null) {
    return empty(
      'Other rules are waiting',
      `Version ${current.value.pending.versionNumber} must be decided or withdrawn before you propose new rules.`,
    );
  }
  if (receiptsOnly === 'off') return page(<ReceiptsNeeded />);
  if (policies === null) {
    return empty(
      "Approval rules can't be read",
      'A product names the approval rules that say who decides on its loans. Ask your administrator for the permission to view them, or try again.',
    );
  }
  if (policies.policies.length === 0) {
    return empty(
      'No approved approval rules',
      'A product names the approval rules that say who decides on its loans. Somebody has to set them up and have them approved first.',
    );
  }
  if (mappingSets === null) {
    return empty(
      "Mapping sets can't be read",
      'Rules name the account mapping set that the product posts with. Ask your administrator for the permission to view mapping sets, or try again.',
    );
  }
  if (mappingSets.sets.length === 0) {
    return empty(
      'No approved mapping set',
      'Rules name the account mapping set that the product posts with. Accounting has to approve one first.',
    );
  }
  const option = (one: { id: string; name: string; code: string }) => ({
    value: one.id,
    label: `${one.name} (${one.code})`,
  });
  return page(
    <LoanRulesForm
      product={product.value}
      defaults={rulesDefaults(approved, {
        mappingSets: mappingSets.sets.map(({ id }) => id),
        policies: policies.policies.map(({ id }) => id),
      })}
      mappingSets={mappingSets.sets.map(option)}
      moreMappingSets={mappingSets.truncated}
      policies={policies.policies.map(option)}
      morePolicies={policies.truncated}
      bylaws={await bylawNotes(holder)}
      contextOrganisationId={selected.context.organization.id}
    />,
  );
}
