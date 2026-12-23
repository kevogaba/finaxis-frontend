import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { MappingSetForm } from '@/modules/accounting/mapping-sets/components/mapping-set-form';
import {
  ONLY_AUTHOR,
  canProposeMappingSet,
  isMappingSetNotFound,
  mappingSetNextSteps,
} from '@/modules/accounting/mapping-sets/mapping-rules';
import {
  getMappingSet,
  listMappings,
  mappingAccountOptions,
} from '@/modules/accounting/mapping-sets/mapping-service';

export const metadata: Metadata = { title: 'Edit mapping set' };

interface EditMappingSetPageProps {
  params: Promise<{ setId: string }>;
}

/** Change a draft. Only its author can, and only while it is a draft. */
export default async function EditMappingSetPage({ params }: EditMappingSetPageProps) {
  const { setId } = await params;
  if (!UUID_PATTERN.test(setId)) notFound();
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const header = (
    <PageHeader
      eyebrow="Accounting · Account mapping"
      title="Edit mapping set"
      description="Change the draft, then submit it for approval. After approval it can't be changed."
    />
  );
  if (!canProposeMappingSet(holder)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const read = await load(Promise.all([getMappingSet(setId), listMappings(setId)]));
  if (!read.ok && isMappingSetNotFound(read.problem.code)) notFound();
  const options = read.ok
    ? await mappingAccountOptions(read.value[1].map((mapping) => mapping.accountId))
    : read;
  if (!read.ok || !options.ok) {
    const problem = read.ok ? (options.ok ? null : options.problem) : read.problem;
    return (
      <>
        {header}
        <Paper>{problem && <ErrorState problem={problem} />}</Paper>
      </>
    );
  }

  const [set, mappings] = read.value;
  const { actions } = mappingSetNextSteps(holder, set, resolved?.profile.user_id ?? null);
  if (!actions.includes('edit')) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState
            title="This set can't be changed"
            description={
              set.status === 'DRAFT'
                ? ONLY_AUTHOR
                : "Only a draft can be changed. To correct an approved set, copy it to a new one from the set's page."
            }
          />
        </Paper>
      </>
    );
  }

  return (
    <>
      {header}
      <Paper>
        <MappingSetForm
          draft={{ id: set.id, rowVersion: set.rowVersion, code: set.code }}
          initial={{
            name: set.name,
            description: set.description ?? '',
            accounts: Object.fromEntries(
              mappings.map((mapping) => [mapping.role, mapping.accountId]),
            ),
          }}
          accounts={options.value.accounts}
          truncated={options.value.truncated}
          cancelHref={`/accounting/mapping-sets/${set.id}`}
          contextOrganisationId={resolved?.context.organization.id}
        />
      </Paper>
    </>
  );
}
