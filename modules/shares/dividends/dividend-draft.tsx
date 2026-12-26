import 'server-only';
import { notFound } from 'next/navigation';
import type { ReactElement } from 'react';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { DividendProblem } from './components/dividend-problem';
import { preparesDividends } from './dividend-rules';
import { getDividend } from './dividend-service';

/** What the pages that change a draft read alike. `failure` is the page itself where there is
 * nothing to change. */
export async function readDraft(id: string, title: string) {
  if (!UUID_PATTERN.test(id)) notFound();
  const [read, selected] = await Promise.all([load(getDividend(id)), getCurrentContextProfile()]);
  const refused = (
    problem: Parameters<typeof DividendProblem>[0]['problem'],
    description?: string,
  ): { failure: ReactElement } => ({
    failure: (
      <DividendProblem
        title={title}
        problem={problem}
        {...(description === undefined ? {} : { description })}
      />
    ),
  });
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return refused(read.problem);
  }
  if (selected.kind !== 'resolved') return { failure: null };
  if (!preparesDividends(permissionHolder(selected.profile))) {
    return refused(null, "Your role doesn't let you change dividends.");
  }
  if (read.value.status !== 'DRAFT') {
    return refused(null, 'This dividend is no longer a draft, so it can’t be changed.');
  }
  return { dividend: read.value, contextOrganisationId: selected.context.organization.id };
}
