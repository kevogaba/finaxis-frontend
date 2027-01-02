import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import FlagOutlined from '@mui/icons-material/FlagOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { RecordHero } from '@/components/data-display/record-hero';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate } from '@/lib/format';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { OpeningActionBar } from '@/modules/accounting/opening-balances/components/opening-action-bar';
import { OpeningStatusChip } from '@/modules/accounting/opening-balances/components/opening-status-chip';
import {
  canReadOpeningBalances,
  openingNextSteps,
} from '@/modules/accounting/opening-balances/opening-rules';
import {
  getOpeningBatch,
  isOpeningBatchNotFound,
} from '@/modules/accounting/opening-balances/opening-service';
import {
  OPENING_WORDS,
  openingDepositsPath,
} from '@/modules/deposits/openings/deposit-opening-rules';
import { openingLoansPath } from '@/modules/lending/openings/loan-opening-rules';
import { openingSharesPath } from '@/modules/shares/openings/opening-shares-rules';

export const metadata: Metadata = { title: 'Opening balances' };

const EYEBROW = `${accountingWorkspace.name} · Opening balances`;

interface OpeningBatchLayoutProps {
  children: ReactNode;
  params: Promise<{ batchId: string }>;
}

/** One batch: its status and what the reader may do now, then its lines and what the members' accounts open with. */
export default async function OpeningBatchLayout({ children, params }: OpeningBatchLayoutProps) {
  const { batchId } = await params;
  if (!UUID_PATTERN.test(batchId)) notFound();

  const plain = (content: ReactNode) => (
    <>
      <PageHeader eyebrow={EYEBROW} title="Opening balances" />
      <Paper>{content}</Paper>
    </>
  );
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  if (!resolved || !canReadOpeningBalances(holder)) {
    return plain(
      <ForbiddenState description="Opening balances need access across the organisation." />,
    );
  }

  const read = await load(getOpeningBatch(batchId));
  if (!read.ok) {
    if (isOpeningBatchNotFound(read.problem.code)) notFound();
    return plain(<ErrorState problem={read.problem} />);
  }
  const batch = read.value;
  const next = openingNextSteps(holder, batch, resolved.profile.user_id);

  return (
    <>
      <RecordHero
        back={{ href: '/accounting/opening-balances', label: 'Back to opening balances' }}
        avatar={{ kind: 'icon', icon: <FlagOutlined /> }}
        eyebrow={EYEBROW}
        title={`Opening balances as of ${formatBusinessDate(batch.openingDate, 'short')}`}
        subtitle={batch.description ?? undefined}
        status={<OpeningStatusChip status={batch.status} />}
        actions={
          <OpeningActionBar
            batchId={batch.id}
            rowVersion={batch.rowVersion}
            actions={next.actions}
            details={{
              openingDate: fromWireDate(batch.openingDate),
              description: batch.description ?? '',
            }}
            contextOrganisationId={resolved.context.organization.id}
          />
        }
        note={next.note}
      />
      <RecordTabs
        label="Opening balance sections"
        tabs={[
          { href: `/accounting/opening-balances/${batch.id}`, label: 'Lines' },
          { href: openingSharesPath(batch.id), label: "Members' shares" },
          { href: openingDepositsPath('bosa', batch.id), label: OPENING_WORDS.bosa.title },
          { href: openingDepositsPath('savings', batch.id), label: OPENING_WORDS.savings.title },
          { href: openingLoansPath(batch.id), label: 'Loans' },
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
