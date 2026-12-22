import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import { TruncatedText } from '@/components/data-display/truncated-text';
import type { ConfigurationChangeRow } from '../configuration-change-rows';

/**
 * The configuration change table. Each time opens the change's drawer in place, as the audit
 * trail's rows do; a row keeps the list's scroll position.
 */
export function ConfigurationChangeTable({
  rows,
  timeZone,
}: {
  rows: readonly ConfigurationChangeRow[];
  timeZone: string;
}) {
  return (
    <TableContainer sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}>
      <Table stickyHeader aria-label="Configuration changes" sx={{ minWidth: 1000 }}>
        <TableHead>
          <TableRow>
            <TableCell>Date &amp; time ({timeZone})</TableCell>
            <TableCell>Changed by</TableCell>
            <TableCell>Configuration</TableCell>
            <TableCell>Change</TableCell>
            <TableCell>Was</TableCell>
            <TableCell>Now</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id} hover>
              <TableCell>
                <Typography variant="body2">{row.date}</Typography>
                <Link
                  component={NextLink}
                  href={row.detailHref}
                  scroll={false}
                  variant="caption"
                  aria-label={`View change: ${row.kindLabel} ${row.columnLabel}, ${row.date} ${row.time}`}
                >
                  {row.time}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell>
                {row.actorFilterHref ? (
                  <Link
                    component={NextLink}
                    href={row.actorFilterHref}
                    scroll={false}
                    variant="body2"
                    noWrap
                    title={row.actorLabel}
                    sx={{ display: 'block', maxWidth: 200 }}
                  >
                    {row.actorLabel}
                    <LinkPendingIndicator />
                  </Link>
                ) : (
                  <TruncatedText value={row.actorLabel} maxWidth={200} />
                )}
                {row.approverLabel && (
                  <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary' }}>
                    Approved by {row.approverLabel}
                  </Typography>
                )}
              </TableCell>
              <TableCell>
                <TruncatedText value={row.entityLabel} maxWidth={240} />
                <Box>
                  <Typography component="span" variant="caption" sx={{ color: 'text.secondary' }}>
                    {row.columnLabel}
                  </Typography>
                </Box>
              </TableCell>
              <TableCell>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  {row.kindLabel}
                </Typography>
              </TableCell>
              <TableCell>
                <TruncatedText value={row.oldLabel} maxWidth={200} />
              </TableCell>
              <TableCell>
                <TruncatedText value={row.newLabel} maxWidth={200} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
