import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { EmptyState } from '@/components/data-display/empty-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { load } from '@/lib/api/load';
import { WaitingRequest } from '@/modules/deposits/requests/components/waiting-request';
import { waitingRequest } from '@/modules/deposits/requests/deposit-request-service';
import { EarlyEndingCard } from '@/modules/deposits/terms/components/early-ending-card';
import { EndEarlyForm } from '@/modules/deposits/terms/components/end-early-form';
import { termPage } from '@/modules/deposits/terms/term-page';
import { earlyText, endingProblem } from '@/modules/deposits/terms/term-rules';
import { getEarlyEnding } from '@/modules/deposits/terms/term-service';

const TITLE = 'End the deposit early';
export const metadata: Metadata = { title: TITLE };

/** What ending a deposit early costs the member, and the request for it. */
export default async function EndEarlyPage({
  params,
}: {
  params: Promise<{ family: string; accountId: string }>;
}) {
  const read = await termPage(params, TITLE, false);
  if (!read.ok) return read.page;
  const { account, term } = read;
  if (term === null) return null; // the page above answered
  const [ending, waiting] = await Promise.all([
    load(getEarlyEnding(account.id)),
    waitingRequest('savings', account.id),
  ]);
  const request = waiting.ok ? waiting.value.request : null;
  if (request) {
    return read.page(
      <PageStack>
        <WaitingRequest family="savings" request={request} />
        <Paper>
          <EmptyState
            title="A request already waits"
            description="Only one request about an account can wait for a decision at a time."
          />
        </Paper>
      </PageStack>,
    );
  }
  // Nobody asks for it before they saw what the member loses.
  const possible = ending.ok && endingProblem(ending.value) === null;
  return read.page(
    <PageStack>
      <EarlyEndingCard read={ending} />
      {possible && (
        <SectionCard
          title="Request"
          description={`${earlyText(term)}. The money stays in this account. Nothing changes until a second person approves.`}
        >
          <EndEarlyForm
            key={account.id}
            accountId={account.id}
            contextOrganisationId={read.contextOrganisationId}
          />
        </SectionCard>
      )}
    </PageStack>,
  );
}
