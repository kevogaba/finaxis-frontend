import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import type { BackendProfile } from '@/auth/context.types';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder, type PermissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import type { OpeningBatch } from '../opening-contract';
import { canPrepareOpeningBalances, NOT_THE_MAKER } from '../opening-rules';
import { isOpeningBatchNotFound, readOpeningBatch } from '../opening-service';

const NOT_A_DRAFT =
  'Only a draft can be changed. One waiting for approval has to be rejected first.';

interface OpeningDetailFormPageProps {
  batchId: string;
  title: string;
  description: string;
  /** The tab the page belongs to. */
  back: { href: string; label: string };
  children: (ready: {
    batch: OpeningBatch;
    holder: PermissionHolder;
    profile: BackendProfile;
    organisationId: string;
  }) => ReactNode | Promise<ReactNode>;
}

/** The frame of the pages that change what stands behind a batch: its maker's, while it is a draft. */
export async function OpeningDetailFormPage({
  batchId,
  title,
  description,
  back,
  children,
}: OpeningDetailFormPageProps) {
  if (!UUID_PATTERN.test(batchId)) notFound();
  const framed = (content: ReactNode) => (
    <>
      <PageHeader eyebrow="Accounting · Opening balances" title={title} description={description} />
      {content}
    </>
  );
  const refused = (content: ReactNode) =>
    framed(
      <Paper sx={{ p: 6, display: 'grid', gap: 3 }}>
        {content}
        <Typography>
          <NextLink href={back.href}>{back.label}</NextLink>
        </Typography>
      </Paper>,
    );
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (selected.kind !== 'resolved' || !canPrepareOpeningBalances(holder)) {
    return framed(
      <Paper>
        <ForbiddenState />
      </Paper>,
    );
  }
  const read = await load(readOpeningBatch(batchId));
  if (!read.ok) {
    if (isOpeningBatchNotFound(read.problem.code)) notFound();
    return refused(<ErrorState problem={read.problem} />);
  }
  const batch = read.value;
  if (batch.status !== 'DRAFT') return refused(<Typography>{NOT_A_DRAFT}</Typography>);
  if (batch.createdBy !== selected.profile.user_id) {
    return refused(<Typography>{NOT_THE_MAKER}</Typography>);
  }
  return framed(
    await children({
      batch,
      holder,
      profile: selected.profile,
      organisationId: selected.context.organization.id,
    }),
  );
}
