import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { withAppliedBranch } from '@/lib/api/branch-options';
import type { Loaded } from '@/lib/api/load';
import type { BranchIndexResult } from '@/lib/api/lookups';
import type { Page } from '@/lib/api/wire';
import type { ApprovalQuery } from '@/lib/approval-kinds';
import { shortId } from '@/lib/format';
import { EmptyState } from './empty-state';
import { ErrorState } from './error-state';
import { ListNavigationProvider } from './list-navigation-context';
import { ListBusyRegion, ListNavigationProgress } from './list-pending-indicator';
import { ListToolbar, type ToolbarField } from './list-toolbar';
import { TablePaginationBar } from './table-pagination-bar';

interface ApprovalListProps {
  approvals: Loaded<Page<unknown>>;
  query: ApprovalQuery<string>;
  /** The kinds the reader may decide. */
  kinds: { value: string; label: string }[];
  /** The branches they may decide at. */
  where: 'all' | readonly string[];
  branches: BranchIndexResult;
  timeZone: string;
  /** The rows of this page. */
  children: ReactNode;
}

/** A module's one list of what waits for a decision, with its filters. */
export function ApprovalList({
  approvals,
  query,
  kinds,
  where,
  branches,
  timeZone,
  children,
}: ApprovalListProps) {
  const branchOptions = withAppliedBranch(
    (where === 'all' ? [...branches.entries.keys()] : where)
      .map((value) => ({
        value,
        label: branches.entries.get(value)?.name ?? `Branch ${shortId(value)}`,
      }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    query.branchId ?? null,
  );
  const notes = [
    query.own &&
      'A colleague decides what you asked for, unless your institution turned the second person off for it.',
    where !== 'all' && 'Only what is of the branches where you may decide is listed.',
    branches.capped && 'Only the first 500 branches are listed in the Branch filter.',
  ].filter((note): note is string => typeof note === 'string');
  const fields: ToolbarField[] = [
    {
      kind: 'select',
      name: 'type',
      label: 'What',
      allLabel: 'Everything I can decide',
      options: kinds,
    },
    {
      kind: 'select',
      name: 'branch_id',
      label: 'Branch',
      allLabel: where === 'all' ? 'All branches' : 'All your branches',
      options: branchOptions,
    },
    {
      kind: 'select',
      name: 'own',
      label: 'Asked by',
      allLabel: 'Other people',
      options: [{ value: 'true', label: 'Me' }],
    },
  ];
  const filtered = query.kind !== undefined || query.branchId !== undefined;
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone={timeZone}
          resultLabel={approvals.ok ? `${String(approvals.value.page.totalItems)} waiting` : ''}
          fields={fields}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {notes.length > 0 && (
            <Box sx={{ display: 'grid', gap: 1.5, px: 4, py: 3 }}>
              {notes.map((note) => (
                <Alert key={note} severity="info" role="note">
                  {note}
                </Alert>
              ))}
            </Box>
          )}
          {!approvals.ok ? (
            <ErrorState problem={approvals.problem} />
          ) : approvals.value.items.length === 0 ? (
            <EmptyState
              title="Nothing is waiting"
              description={
                filtered
                  ? 'Nothing that matches these filters is waiting.'
                  : query.own
                    ? 'Nothing you asked for is waiting.'
                    : 'Nobody is waiting for your decision.'
              }
            />
          ) : (
            children
          )}
          {approvals.ok && <TablePaginationBar page={approvals.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
