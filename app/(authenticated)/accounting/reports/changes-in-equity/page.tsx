import type { Metadata } from 'next';
import { ChangesInEquityView } from '@/modules/accounting/reports/components/changes-in-equity-view';
import { classifiedStatementPage } from '@/modules/accounting/reports/components/classified-statement-page';
import { getChangesInEquity } from '@/modules/accounting/reports/report-service';

export const metadata: Metadata = { title: 'Changes in equity' };

export default function ChangesInEquityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return classifiedStatementPage({
    searchParams,
    title: 'Changes in equity',
    description:
      'How each part of equity moved over a fiscal period or a window of up to 366 days.',
    path: '/accounting/reports/changes-in-equity',
    scheme: 'EQUITY_COMPONENT',
    read: getChangesInEquity,
    view: (statement) => <ChangesInEquityView statement={statement} />,
  });
}
