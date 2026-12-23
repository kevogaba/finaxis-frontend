import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAllTenantWide, permissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { formatBusinessDate } from '@/lib/format';
import { PackVersionForm } from '@/modules/platform-administration/regulatory/components/pack-version-form';
import {
  rowFromParameter,
  wireToIsoDate,
} from '@/modules/platform-administration/regulatory/pack-form-rules';
import {
  getPackVersion,
  getRegulatoryPack,
} from '@/modules/platform-administration/regulatory/pack-service';
import { isPackId } from '@/modules/platform-administration/regulatory/pack-query';

export const metadata: Metadata = { title: 'Edit a pack version' };

const PROPOSE = withViews(['regulatory_pack.propose']);
const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface EditPackVersionPageProps {
  params: Promise<{ packId: string; versionId: string }>;
}

/**
 * Amends a draft's parameters, as its author. The start date and summary are shown, not edited: the
 * platform amends the parameter set only, and each row not changed is sent back as it was read.
 */
export default async function EditPackVersionPage({ params }: EditPackVersionPageProps) {
  const { packId, versionId } = await params;
  // Both ids are checked before any read (rule 7).
  if (!isPackId(packId) || !UUID_SHAPE.test(versionId)) notFound();

  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const callerId = resolved?.profile.user_id ?? null;
  const header = <PageHeader eyebrow="Regulatory packs" title="Edit a draft version" />;

  if (!canAllTenantWide(holder, PROPOSE)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const [pack, version] = await Promise.all([
    load(getRegulatoryPack(packId)),
    load(getPackVersion(packId, versionId)),
  ]);
  const failure = !pack.ok ? pack.problem : !version.ok ? version.problem : null;
  if (failure !== null || !pack.ok || !version.ok) {
    return (
      <>
        {header}
        <Paper>{failure && <ErrorState problem={failure} />}</Paper>
      </>
    );
  }

  const facts = version.value;
  const blocked =
    pack.value.status !== 'ACTIVE'
      ? {
          title: 'Pack retired',
          description: 'The pack is retired, so this version can no longer be changed.',
        }
      : facts.status !== 'DRAFT'
        ? {
            title: 'Not a draft',
            description: 'Only a draft can be changed. This version has moved on.',
          }
        : callerId !== facts.proposedBy
          ? {
              title: 'Only the author can change it',
              description: 'Only the person who proposed this version can change it.',
            }
          : null;
  if (blocked !== null) {
    return (
      <>
        <PageHeader
          eyebrow="Regulatory packs"
          title="Edit a draft version"
          description={pack.value.name}
        />
        <Paper>
          <EmptyState title={blocked.title} description={blocked.description} />
        </Paper>
      </>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow="Regulatory packs"
        title={`Edit version ${facts.versionNumber}`}
        description={pack.value.name}
      />
      <Paper>
        <PackVersionForm
          mode="amend"
          packId={packId}
          versionId={versionId}
          effectiveFrom={wireToIsoDate(facts.effectiveFrom)}
          changeSummary={facts.changeSummary}
          rows={facts.parameters.map(rowFromParameter)}
          factsNote={`Takes effect on ${formatBusinessDate(facts.effectiveFrom, 'short')}. Summary: ${facts.changeSummary}`}
          cancelHref={`/platform-admin/regulatory-packs/${packId}/versions/${versionId}`}
          contextOrganisationId={resolved?.context.organization.id}
        />
      </Paper>
    </>
  );
}
