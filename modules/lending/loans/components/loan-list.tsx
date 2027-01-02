import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar, type ToolbarField } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import type { Loaded } from '@/lib/api/load';
import type { PageMetadata } from '@/lib/api/wire';
import type { Loan } from '../loan-contract';

/** A filter to choose from; none where there is nothing to choose. */
export const selectField = (
  name: string,
  label: string,
  allLabel: string,
  options: Extract<ToolbarField, { kind: 'select' }>['options'],
): ToolbarField[] =>
  options.length === 0 ? [] : [{ kind: 'select', name, label, allLabel, options }];

interface LoanListProps {
  loans: Loaded<{ items: readonly Loan[]; page: PageMetadata }>;
  /** What the count is of, such as `loan`. */
  noun: string;
  fields: ToolbarField[];
  notes: readonly (string | false | undefined)[];
  /** Whether a branch is chosen, so a refusal is about that branch. */
  ofBranch: boolean;
  empty: { title: string; description: string };
  /** The table of a page that has rows. */
  children: ReactNode;
}

/** A paginated list of loans with its filters and every state it can be in. */
export function LoanList({ loans, noun, fields, notes, ofBranch, empty, children }: LoanListProps) {
  const shown = notes.filter((note): note is string => typeof note === 'string');
  const total = loans.ok ? loans.value.page.totalItems : 0;
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone="UTC"
          resultLabel={loans.ok ? `${String(total)} ${noun}${total === 1 ? '' : 's'}` : ''}
          fields={fields}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {shown.length > 0 && (
            <Box sx={{ display: 'grid', gap: 1.5, px: 4, py: 3 }}>
              {shown.map((note) => (
                <Alert key={note} severity="info" role="note">
                  {note}
                </Alert>
              ))}
            </Box>
          )}
          {!loans.ok ? (
            loans.problem.code === 'forbidden' && ofBranch ? (
              <EmptyState
                title="You don't have access to this branch's loans."
                description="Choose one of your branches in the Branch filter, or clear it."
              />
            ) : (
              <ErrorState problem={loans.problem} />
            )
          ) : loans.value.items.length === 0 ? (
            <EmptyState {...empty} />
          ) : (
            children
          )}
          {loans.ok && <TablePaginationBar page={loans.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
