import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import {
  getChartIndex,
  journalAccountOptions,
  readFunctionalCurrency,
} from '@/modules/accounting/journals/account-options';
import {
  WRITE_NEEDS_CHART,
  canWriteJournals,
  journalActionPermitted,
} from '@/modules/accounting/journals/journal-rules';
import type { JournalFormValues } from '@/modules/accounting/journals/journal-form-schema';
import { JournalWizard } from '@/modules/accounting/journals/components/journal-wizard';

export const metadata: Metadata = { title: 'New journal' };

const BACK = '/accounting/manual-journals';

/** A new journal's blank header and the two lines every journal starts with. */
const EMPTY: JournalFormValues = {
  title: '',
  narrative: '',
  externalReference: '',
  transactionDate: '',
  valueDate: '',
  postingDate: '',
  lines: [
    {
      accountId: '',
      side: 'DEBIT',
      amount: '',
      currencyCode: '',
      narrative: '',
      rate: '',
      functionalAmount: '',
    },
    {
      accountId: '',
      side: 'CREDIT',
      amount: '',
      currencyCode: '',
      narrative: '',
      rate: '',
      functionalAmount: '',
    },
  ],
};

/** Record a manual journal as a draft (R3, R7). A different person approves it. */
export default async function NewManualJournalPage() {
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const header = (
    <PageHeader
      eyebrow="Accounting · Manual journals"
      title="New journal"
      description="A new journal starts as a draft. After you submit it, a different person must approve it."
    />
  );

  if (!journalActionPermitted(holder, 'edit')) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }
  if (!canWriteJournals(holder)) {
    return (
      <>
        {header}
        <Paper sx={{ p: 6, display: 'grid', gap: 3 }}>
          <Typography>{WRITE_NEEDS_CHART}</Typography>
          <Typography>
            <NextLink href={BACK}>Back to manual journals</NextLink>
          </Typography>
        </Paper>
      </>
    );
  }

  const index = await load(getChartIndex());
  if (!index.ok) {
    return (
      <>
        {header}
        <Paper>
          <ErrorState problem={index.problem} />
        </Paper>
      </>
    );
  }
  const functionalCurrency = await readFunctionalCurrency(holder, index.value);
  const branch = resolved?.context.branch ?? null;

  return (
    <>
      {header}
      <Paper>
        <JournalWizard
          mode="create"
          defaults={EMPTY}
          options={journalAccountOptions(index.value)}
          truncated={index.value.truncated}
          functionalCurrency={functionalCurrency}
          branchLabel={branch?.name ?? 'All branches (institution level)'}
          cancelHref={BACK}
          contextOrganisationId={resolved?.context.organization.id}
        />
      </Paper>
    </>
  );
}
