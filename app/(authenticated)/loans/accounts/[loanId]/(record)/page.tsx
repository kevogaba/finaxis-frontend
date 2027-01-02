import Link from '@mui/material/Link';
import { canTenantWide } from '@/auth/permissions';
import { DescriptionList } from '@/components/data-display/description-list';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { shortId } from '@/lib/format';
import { LoanOwedTable } from '@/modules/lending/loans/components/loan-owed-table';
import { LoanDeductionTable } from '@/modules/lending/loans/components/loan-record-tables';
import { readLoanForTab } from '@/modules/lending/loans/loan-page';
import { aboutItems, loanPath, memberLoansPath } from '@/modules/lending/loans/loan-rules';
import { listDeductions } from '@/modules/lending/loans/loan-service';
import { PREPAYMENT_LABELS } from '@/modules/lending/products/loan-product-rules';
import { getLoanVersion } from '@/modules/lending/products/loan-product-service';
import { readMembers } from '@/modules/members/data-requests/request-service';

/** The latest months an employer paid something else; older ones are in the check-off pages. */
const DEDUCTIONS_SHOWN = 5;

/** What is owed, where the loan stands and what an employer did not deduct as asked. */
export default async function LoanPage({ params }: { params: Promise<{ loanId: string }> }) {
  const { loanId } = await params;
  const page = await readLoanForTab(loanId);
  if (page === null) return null; // the layout says why
  const { loan, holder } = page;
  const [members, deductions, version] = await Promise.all([
    readMembers([loan.memberId], holder),
    load(listDeductions(loanId, { page: 0, size: DEDUCTIONS_SHOWN })),
    canTenantWide(holder, 'loan_product.view') ? load(getLoanVersion(loan.productVersionId)) : null,
  ]);
  const member = members.get(loan.memberId);
  return (
    <PageStack>
      <SectionCard title="What is owed">
        <LoanOwedTable loan={loan} />
      </SectionCard>
      <SectionCard title="About the loan">
        <DescriptionList
          items={[
            {
              label: 'Member',
              value: member ? (
                <Link component={NextLink} href={memberLoansPath(loan.memberId)}>
                  {member.displayName}
                </Link>
              ) : (
                `Member ${shortId(loan.memberId)}`
              ),
            },
            ...aboutItems(loan),
            ...(version?.ok
              ? [
                  {
                    label: 'Repaying early',
                    value: PREPAYMENT_LABELS[version.value.rules.prepayment],
                  },
                ]
              : []),
            ...(loan.replacesLoanId === null
              ? []
              : [
                  {
                    label: 'Cleared an earlier loan',
                    value: (
                      <Link component={NextLink} href={loanPath(loan.replacesLoanId)}>
                        Open that loan
                      </Link>
                    ),
                  },
                ]),
          ]}
        />
      </SectionCard>
      {deductions.ok ? (
        deductions.value.items.length > 0 && (
          <SectionCard
            title="Not deducted as asked"
            description="The latest months in which the employer paid something else than it was asked for this member. The figures are of everything deducted for them, not only this loan."
          >
            <LoanDeductionTable deductions={deductions.value.items} />
          </SectionCard>
        )
      ) : (
        <SectionCard title="Not deducted as asked">
          <ErrorState problem={deductions.problem} />
        </SectionCard>
      )}
    </PageStack>
  );
}
