import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { JournalNumberJump } from '@/modules/accounting/posted-journals/components/journal-number-jump';
import { isEntryNumber } from '@/modules/accounting/posted-journals/posted-query';
import { canReadPostedJournals } from '@/modules/accounting/posted-journals/posted-rules';
import {
  getPostedJournalByNumber,
  isPostedJournalHidden,
  isPostedJournalNotFound,
} from '@/modules/accounting/posted-journals/posted-service';

export const metadata: Metadata = { title: 'Find a journal' };

const EYEBROW = accountingWorkspace.name;
const DESCRIPTION = 'Go to a posted journal by its entry number.';
const HINT = 'Enter an entry number: digits only, like 1001.';
const FORBIDDEN_DESCRIPTION = 'Posted journals need the journal view permission.';

interface FindJournalPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * The entry-number jump's target (R15). A number that names a journal the reader can see redirects
 * to its record; anything else is said under the field, with no list query behind it.
 */
export default async function FindJournalPage({ searchParams }: FindJournalPageProps) {
  const raw = (await searchParams).number;
  const number = Array.isArray(raw) ? raw[0] : raw;
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const header = <PageHeader eyebrow={EYEBROW} title="Find a journal" description={DESCRIPTION} />;

  if (!resolved || !canReadPostedJournals(holder)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState description={FORBIDDEN_DESCRIPTION} />
        </Paper>
      </>
    );
  }

  if (number === undefined) {
    return (
      <>
        {header}
        <Paper sx={{ p: 4 }}>
          <JournalNumberJump />
        </Paper>
      </>
    );
  }

  if (!isEntryNumber(number)) {
    return (
      <>
        {header}
        <Paper sx={{ p: 4 }}>
          <JournalNumberJump defaultValue={number} error={HINT} />
        </Paper>
      </>
    );
  }

  const result = await load(getPostedJournalByNumber(number));
  if (result.ok) redirect(`/accounting/journals/${result.value.id}`);

  const code = result.problem.code;
  let message: string;
  if (isPostedJournalNotFound(code)) {
    message = `No journal has the number ${number}.`;
  } else if (isPostedJournalHidden(code)) {
    message = `No journal numbered ${number} is on a branch you can see.`;
  } else {
    return (
      <>
        {header}
        <Paper>
          <ErrorState problem={result.problem} />
        </Paper>
      </>
    );
  }

  return (
    <>
      {header}
      <Paper sx={{ p: 4 }}>
        <JournalNumberJump defaultValue={number} error={message} />
      </Paper>
    </>
  );
}
