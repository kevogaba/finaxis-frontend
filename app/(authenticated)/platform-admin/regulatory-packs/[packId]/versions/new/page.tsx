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
import { PackVersionForm } from '@/modules/platform-administration/regulatory/components/pack-version-form';
import {
  rowFromParameter,
  blankRow,
  type ParameterRow,
} from '@/modules/platform-administration/regulatory/pack-form-rules';
import {
  getPackVersion,
  getRegulatoryPack,
  listPackVersions,
} from '@/modules/platform-administration/regulatory/pack-service';
import { isPackId } from '@/modules/platform-administration/regulatory/pack-query';
import {
  PACK_VERSION_STATUS_LABELS,
  proposeOffer,
} from '@/modules/platform-administration/regulatory/pack-rules';

export const metadata: Metadata = { title: 'Propose a pack version' };

const PROPOSE = withViews(['regulatory_pack.propose']);
const PACKS = '/platform-admin/regulatory-packs';

interface NewPackVersionPageProps {
  params: Promise<{ packId: string }>;
}

/**
 * Proposes a version of the pack. The parameters open prefilled from the pack's latest approved
 * version (the platform has no catalogue route), so a change starts from what is in force. The start
 * date and summary are the new version's own; the platform checks them on submit.
 */
export default async function NewPackVersionPage({ params }: NewPackVersionPageProps) {
  const { packId } = await params;
  if (!isPackId(packId)) notFound(); // before any read

  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const header = (
    <PageHeader
      eyebrow="Regulatory packs"
      title="Propose a version"
      description="A second person checks the version before it takes effect."
    />
  );

  // The nav hides this page without the code; a direct visit gets the inline state, with no read.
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

  const [pack, newest, approved] = await Promise.all([
    load(getRegulatoryPack(packId)),
    load(listPackVersions(packId, { page: 0, size: 1 })),
    load(listPackVersions(packId, { status: 'APPROVED', page: 0, size: 1 })),
  ]);
  const failure = !pack.ok
    ? pack.problem
    : !newest.ok
      ? newest.problem
      : !approved.ok
        ? approved.problem
        : null;
  if (failure !== null || !pack.ok || !newest.ok || !approved.ok) {
    return (
      <>
        {header}
        <Paper>{failure && <ErrorState problem={failure} />}</Paper>
      </>
    );
  }

  const openVersion = newest.value.items[0] ?? null;
  const open =
    openVersion !== null &&
    (openVersion.status === 'DRAFT' || openVersion.status === 'PENDING_APPROVAL')
      ? { id: openVersion.id, versionNumber: openVersion.versionNumber, status: openVersion.status }
      : null;
  const offer = proposeOffer({
    packStatus: pack.value.status,
    canPropose: true,
    openVersion: open,
  });
  if (!offer.enabled) {
    return (
      <>
        {header}
        <Paper>
          <EmptyState
            title="No version can be proposed"
            description={
              open === null
                ? (offer.reason ?? 'A version cannot be proposed now.')
                : `${offer.reason ?? ''} Status: ${PACK_VERSION_STATUS_LABELS[open.status]}.`
            }
          />
        </Paper>
      </>
    );
  }

  // The prefill: the latest approved version's parameters, each row sent back as it was read.
  const latest = approved.value.items[0] ?? null;
  let rows: ParameterRow[] = [blankRow()];
  if (latest !== null) {
    const detail = await load(getPackVersion(packId, latest.id));
    if (!detail.ok) {
      return (
        <>
          {header}
          <Paper>
            <ErrorState problem={detail.problem} />
          </Paper>
        </>
      );
    }
    if (detail.value.parameters.length > 0) {
      rows = detail.value.parameters.map(rowFromParameter);
    }
  }

  return (
    <>
      {header}
      <Paper>
        <PackVersionForm
          mode="propose"
          packId={packId}
          effectiveFrom=""
          changeSummary=""
          rows={rows}
          cancelHref={`${PACKS}/${packId}`}
          contextOrganisationId={resolved?.context.organization.id}
        />
      </Paper>
    </>
  );
}
