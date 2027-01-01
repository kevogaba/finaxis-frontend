import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import { DescriptionList } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { readApplicationForTab } from '@/modules/lending/applications/application-page';
import {
  editIncomePath,
  editLoanPath,
  editOtherLoansPath,
  financeItems,
  requestItems,
} from '@/modules/lending/applications/application-rules';
import { getFinances } from '@/modules/lending/applications/application-service';
import { loanPath } from '@/modules/lending/loans/loan-rules';
import { OtherLoanTable } from '@/modules/lending/applications/components/review-tables';

const change = (href: string, what: string) => (
  <Button component={NextLink} href={href} variant="outlined" aria-label={`Change ${what}`}>
    Change
  </Button>
);

/** What was asked for, and what the applicant earns and owes for those who may see it. */
export default async function ApplicationRequestPage({
  params,
}: {
  params: Promise<{ applicationId: string }>;
}) {
  const { applicationId } = await params;
  const page = await readApplicationForTab(applicationId);
  if (page === null) return null; // the layout says why
  const { application, acts } = page;
  const finances = page.finances ? await load(getFinances(applicationId)) : null;
  return (
    <PageStack>
      <SectionCard
        title="The loan"
        actions={acts.edit ? change(editLoanPath(applicationId), 'the loan') : undefined}
      >
        <DescriptionList
          items={[
            ...requestItems(application),
            ...(application.changesLoanId === null
              ? []
              : [
                  {
                    label: 'The loan it changes',
                    value: (
                      <Link component={NextLink} href={loanPath(application.changesLoanId)}>
                        Open the loan
                      </Link>
                    ),
                  },
                ]),
          ]}
        />
      </SectionCard>
      {finances === null ? (
        <SectionCard title="Income and other loans">
          <EmptyState
            title="Kept private"
            description="You need the permission to view what an applicant earns and owes."
          />
        </SectionCard>
      ) : !finances.ok ? (
        <SectionCard title="Income and other loans">
          <ErrorState problem={finances.problem} />
        </SectionCard>
      ) : (
        <>
          <SectionCard
            title="Income"
            description="It was recorded that you looked at this."
            actions={acts.edit ? change(editIncomePath(applicationId), 'the income') : undefined}
          >
            <DescriptionList items={financeItems(finances.value)} />
          </SectionCard>
          <SectionCard
            title="Other loans"
            actions={
              acts.edit ? change(editOtherLoansPath(applicationId), 'the other loans') : undefined
            }
          >
            {finances.value.otherLoans === null ? (
              <EmptyState
                title="Not asked yet"
                description="Nobody has written down whether they owe money to anybody else."
              />
            ) : finances.value.otherLoans.length === 0 ? (
              <EmptyState title="None" description="They owe nobody else, as they said." />
            ) : (
              <OtherLoanTable
                loans={finances.value.otherLoans}
                currencyCode={finances.value.currencyCode}
              />
            )}
          </SectionCard>
        </>
      )}
    </PageStack>
  );
}
