import Paper from '@mui/material/Paper';
import { EmptyState } from '@/components/data-display/empty-state';

/** A page with no form on it, because the form could only be refused. */
export function NotNow({ title, description }: { title: string; description: string }) {
  return (
    <Paper>
      <EmptyState title={title} description={description} />
    </Paper>
  );
}
