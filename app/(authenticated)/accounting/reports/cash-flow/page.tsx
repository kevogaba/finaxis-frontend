import type { Metadata } from 'next';
import { CashFlowView } from '@/modules/accounting/reports/components/cash-flow-view';
import { classifiedStatementPage } from '@/modules/accounting/reports/components/classified-statement-page';
import { getCashFlow } from '@/modules/accounting/reports/report-service';

export const metadata: Metadata = { title: 'Cash flow statement' };

export default function CashFlowPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return classifiedStatementPage({
    searchParams,
    title: 'Cash flow statement',
    description:
      'Where cash came from and went over a fiscal period or a window of up to 366 days.',
    path: '/accounting/reports/cash-flow',
    scheme: 'CASH_FLOW',
    read: getCashFlow,
    view: (statement) => <CashFlowView statement={statement} />,
  });
}
