import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatInstant } from '@/lib/format';
import { languageName } from '@/modules/administration/regulatory-profile/profile-rules';
import { channelLabel, eventLabel } from '../message-catalogue';
import type { MessageTemplate } from '../message-template-contract';
import { messageHref, type MessageSet } from '../message-template-query';
import { wordingLabel } from '../message-template-rules';

/** The texts on one page of the list. A message the institution rewrote has two rows. */
export function MessageTemplateTable({
  set,
  templates,
  timeZone,
}: {
  set: MessageSet;
  templates: readonly MessageTemplate[];
  timeZone: string;
}) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Message templates table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Message templates" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Message</TableCell>
            <TableCell>Channel</TableCell>
            <TableCell>Language</TableCell>
            {set === 'own' && <TableCell>Wording</TableCell>}
            <TableCell>Last changed</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {templates.map((template) => (
            <TableRow key={template.id}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={messageHref(template, set)}
                  variant="body2"
                  sx={{ fontWeight: 700 }}
                >
                  {eventLabel(template.eventCode)}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell>{channelLabel(template.channel)}</TableCell>
              <TableCell>{languageName(template.language)}</TableCell>
              {set === 'own' && <TableCell>{wordingLabel(template)}</TableCell>}
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {formatInstant(template.updatedAt, timeZone).date}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
