import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { isAccountNotFound } from '@/modules/accounting/chart/chart-rules';
import { getGlAccount } from '@/modules/accounting/chart/chart-service';
import {
  canClassify,
  classificationFields,
  classifyBlocked,
} from '@/modules/accounting/classification/classification-rules';
import {
  readClassifications,
  readReportingLines,
  readRequirements,
} from '@/modules/accounting/classification/classification-service';
import { ClassificationForm } from '@/modules/accounting/classification/components/classification-form';

export const metadata: Metadata = { title: 'Reporting lines' };

interface ReportingLinesPageProps {
  params: Promise<{ accountId: string }>;
}

/** Choose the account's line on each statement and return form (`gl_account.update`). */
export default async function ReportingLinesPage({ params }: ReportingLinesPageProps) {
  const { accountId } = await params;
  if (!UUID_PATTERN.test(accountId)) notFound();

  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const header = (subject?: string) => (
    <PageHeader
      eyebrow="Accounting · Chart of accounts"
      title="Reporting lines"
      description={
        subject === undefined
          ? 'Where this account appears on statements and returns.'
          : `Where ${subject} appears on statements and returns.`
      }
    />
  );
  if (!canClassify(holder)) {
    return (
      <>
        {header()}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const read = await load(
    Promise.all([
      getGlAccount(accountId),
      readClassifications(accountId),
      readRequirements(),
      readReportingLines(),
    ]),
  );
  if (!read.ok) {
    if (isAccountNotFound(read.problem.code)) notFound();
    return (
      <>
        {header()}
        <Paper>
          <ErrorState problem={read.problem} />
        </Paper>
      </>
    );
  }

  const [account, held, requirements, { lines, more }] = read.value;
  const heading = header(`${account.code} ${account.name}`);
  const blocked = classifyBlocked(account);
  if (blocked !== null) {
    return (
      <>
        {heading}
        <Paper>
          <ForbiddenState title="These reporting lines can't change" description={blocked} />
        </Paper>
      </>
    );
  }
  const fields = classificationFields(account, lines, held, requirements);
  // Lines held that no longer apply can still be removed, so the form stays.
  if (fields.length === 0 && held.length === 0) {
    return (
      <>
        {heading}
        <Paper>
          <EmptyState
            title="No reporting lines to choose from"
            description={
              requirements.packBound
                ? "Your regulatory pack has no statement or return lines for this account's class yet."
                : 'Your institution has no regulatory pack in force.'
            }
          />
        </Paper>
      </>
    );
  }

  return (
    <>
      {heading}
      <Paper>
        {more && (
          <Box sx={{ px: 4.5, pt: 4.5 }}>
            <Alert severity="info">
              Your regulatory pack has more than 1,000 lines. Only the first 1,000 can be chosen
              here.
            </Alert>
          </Box>
        )}
        <ClassificationForm
          accountId={account.id}
          fields={fields}
          opened={held.map(({ scheme, statementCode, lineId }) => ({
            scheme,
            statementCode,
            lineId,
          }))}
          contextOrganisationId={resolved?.context.organization.id}
          cancelHref={`/accounting/accounts/${account.id}`}
        />
      </Paper>
    </>
  );
}
