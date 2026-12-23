import type { Metadata } from 'next';
import Alert from '@mui/material/Alert';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { MappingSetForm } from '@/modules/accounting/mapping-sets/components/mapping-set-form';
import { canProposeMappingSet } from '@/modules/accounting/mapping-sets/mapping-rules';
import {
  getMappingSet,
  listMappings,
  mappingAccountOptions,
} from '@/modules/accounting/mapping-sets/mapping-service';

export const metadata: Metadata = { title: 'New mapping set' };

interface NewMappingSetPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Create a draft. `?from=<set id>` starts it with that set's accounts, name and description: the way
 * to correct an approved set, which can't be changed. */
export default async function NewMappingSetPage({ searchParams }: NewMappingSetPageProps) {
  const { from } = await searchParams;
  const sourceId = typeof from === 'string' && UUID_PATTERN.test(from) ? from : null;
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const header = (
    <PageHeader
      eyebrow="Accounting · Account mapping"
      title="New mapping set"
      description="A new set starts as a draft. After you submit it, someone else must approve it before posting rules can use it."
    />
  );
  if (!canProposeMappingSet(permissionHolder(resolved?.profile))) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const source =
    sourceId === null
      ? null
      : await load(Promise.all([getMappingSet(sourceId), listMappings(sourceId)]));
  const [copied, mappings] = source?.ok ? source.value : [null, []];
  const options = await mappingAccountOptions(mappings.map((mapping) => mapping.accountId));
  if (!options.ok) {
    return (
      <>
        {header}
        <Paper>
          <ErrorState problem={options.problem} />
        </Paper>
      </>
    );
  }

  return (
    <>
      {header}
      <PageStack>
        {copied && (
          <Alert severity="info">
            Copied from {copied.code}. Give the new set its own code, then change what you need.
            Approving it doesn&apos;t retire {copied.code}.
          </Alert>
        )}
        {source?.ok === false && (
          <Alert severity="warning">
            We couldn&apos;t read the set to copy, so this form starts empty. Go back and try again
            if you need its accounts.
          </Alert>
        )}
        <Paper>
          <MappingSetForm
            initial={
              copied
                ? {
                    name: copied.name,
                    description: copied.description ?? '',
                    accounts: Object.fromEntries(
                      mappings.map((mapping) => [mapping.role, mapping.accountId]),
                    ),
                  }
                : undefined
            }
            accounts={options.value.accounts}
            truncated={options.value.truncated}
            cancelHref={
              copied ? `/accounting/mapping-sets/${copied.id}` : '/accounting/mapping-sets'
            }
            contextOrganisationId={resolved?.context.organization.id}
          />
        </Paper>
      </PageStack>
    </>
  );
}
