import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { StatusChip } from '@/components/data-display/status-chip';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import type { FileLayout } from '../file-layout-contract';
import { FORMAT_LABELS, KIND_LABELS, layoutPath } from '../file-layout-rules';

/** The file layouts by code, the platform's one order. */
export function FileLayoutTable({ layouts }: { layouts: readonly FileLayout[] }) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="File layouts table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="File layouts" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Name</TableCell>
            <TableCell>Code</TableCell>
            <TableCell>Used for</TableCell>
            <TableCell>File type</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {layouts.map((layout) => (
            <TableRow key={layout.id}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={layoutPath(layout.id)}
                  variant="body2"
                  noWrap
                  title={layout.name}
                  sx={{ display: 'block', maxWidth: 320, fontWeight: 700 }}
                >
                  {layout.name}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell sx={{ fontFamily: 'monospace' }}>{layout.code}</TableCell>
              <TableCell>{KIND_LABELS[layout.kind]}</TableCell>
              <TableCell>{FORMAT_LABELS[layout.format]}</TableCell>
              <TableCell>
                <StatusChip value={layout.status} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
