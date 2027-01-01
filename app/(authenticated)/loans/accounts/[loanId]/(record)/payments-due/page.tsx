import { ListToolbar } from '@/components/data-display/list-toolbar';
import { load } from '@/lib/api/load';
import { parsePaging } from '@/lib/api/paging';
import { toSearchParams } from '@/lib/api/query-string';
import { InstalmentTable } from '@/modules/lending/loans/components/loan-record-tables';
import { LoanTabList } from '@/modules/lending/loans/components/loan-tab-list';
import { readLoanForTab } from '@/modules/lending/loans/loan-page';
import { LOAN_PAGE_SIZE, planOf } from '@/modules/lending/loans/loan-query';
import { paymentsDuePath } from '@/modules/lending/loans/loan-rules';
import { listInstalments } from '@/modules/lending/loans/loan-service';

interface PaymentsDuePageProps {
  params: Promise<{ loanId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** What is due and when, under the plan in use or an earlier one. */
export default async function PaymentsDuePage({ params, searchParams }: PaymentsDuePageProps) {
  const { loanId } = await params;
  const query = toSearchParams(await searchParams);
  const page = await readLoanForTab(loanId);
  if (page === null) return null; // the layout says why
  const { loan } = page;
  const plan = planOf(query, loan.plan);
  const inUse = plan === loan.plan;
  return (
    <LoanTabList
      title="Payments due"
      description={
        inUse
          ? 'The plan in use. Repaying early or changing the loan starts a new plan.'
          : 'An earlier plan, kept as it was. It no longer applies.'
      }
      path={paymentsDuePath(loanId)}
      query={query}
      read={await load(listInstalments(loanId, plan, parsePaging(query, LOAN_PAGE_SIZE)))}
      empty={{
        title: 'No payments',
        description: 'This loan has no plan of payments.',
      }}
      toolbar={
        loan.plan > 1 && (
          <ListToolbar
            timeZone="UTC"
            resultLabel=""
            fields={[
              {
                kind: 'select',
                name: 'plan',
                label: 'Plan',
                allLabel: `Plan ${String(loan.plan)}, in use`,
                options: Array.from({ length: loan.plan - 1 }, (_, index) => {
                  const value = String(loan.plan - 1 - index);
                  return { value, label: `Plan ${value}` };
                }),
              },
            ]}
          />
        )
      }
    >
      {(lines) => <InstalmentTable loan={loan} lines={lines} inUse={inUse} />}
    </LoanTabList>
  );
}
