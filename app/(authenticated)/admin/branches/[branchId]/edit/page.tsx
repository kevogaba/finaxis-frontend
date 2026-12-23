import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getBranchIndex } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import {
  canEditBranch,
  EDIT_DRAFT_WARNING,
  EDITABLE_BRANCH_STATES,
  parentOptions,
  SCOPED_BRANCHES_NOTE,
  scopedBranchView,
} from '@/modules/administration/branches/branch-rules';
import { getBranch } from '@/modules/administration/branches/branch-service';
import { BranchDraftForm } from '@/modules/administration/branches/components/branch-draft-form';

export const metadata: Metadata = { title: 'Edit branch' };

interface EditBranchPageProps {
  params: Promise<{ branchId: string }>;
}

/** Edit as a page of its own: without the record's tabs and actions, which could leave a half-typed
 * form (docs/ui-patterns.md, Forms). */
export default async function EditBranchPage({ params }: EditBranchPageProps) {
  const { branchId } = await params;
  if (!UUID_PATTERN.test(branchId)) notFound();
  const [branch, selected] = await Promise.all([
    load(getBranch(branchId)), // cached: the layout's read
    getCurrentContextProfile(),
  ]);
  if (!branch.ok) {
    if (branch.problem.code === 'resource_not_found') notFound();
    return (
      <>
        <PageHeader eyebrow="Administration · Branches" title="Edit branch" />
        <Paper>
          {branch.problem.code === 'forbidden' ? (
            <ForbiddenState description="You don't have access to this branch." />
          ) : (
            <ErrorState problem={branch.problem} />
          )}
        </Paper>
      </>
    );
  }

  const record = branch.value;
  const header = (
    <PageHeader
      eyebrow={`Administration · Branches · ${record.branchName}`}
      title="Edit branch"
      description="Change the name, parent branch, timezone or address. The code and type are fixed."
    />
  );
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  if (!canEditBranch(record, holder)) {
    const stateRefuses = !EDITABLE_BRANCH_STATES.includes(record.status);
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState
            title={stateRefuses ? "This branch can't be edited" : undefined}
            description={
              stateRefuses ? 'Only a draft or an active branch can be edited.' : undefined
            }
          />
        </Paper>
      </>
    );
  }

  // The branches `branch.view` covers; the current parent shows whether or not it is among them.
  const index = await getBranchIndex();
  return (
    <>
      {header}
      <SectionCard title="Details">
        {record.status === 'DRAFT' && (
          <Box sx={{ px: 4.5, pt: 4.5 }}>
            <Alert severity="warning">{EDIT_DRAFT_WARNING}</Alert>
          </Box>
        )}
        <BranchDraftForm
          branch={{
            id: record.id,
            branchCode: record.branchCode,
            branchName: record.branchName,
            branchType: record.branchType,
            parentBranchId: record.parentBranchId,
            timezone: record.timezone,
            address: record.address,
          }}
          parents={parentOptions(index, record.id, record.parentBranchId)}
          // BG-03: a branch-scoped editor's index lists only the branches its `branch.view` covers.
          parentsNote={scopedBranchView(holder) ? `Optional. ${SCOPED_BRANCHES_NOTE}` : undefined}
          defaultTimeZone={record.timezone}
          contextOrganisationId={resolved?.context.organization.id}
        />
      </SectionCard>
    </>
  );
}
