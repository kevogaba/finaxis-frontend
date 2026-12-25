import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate } from '@/lib/format';
import { FileDownload } from '../../record/components/file-download';
import { documentLabel, documentName, replacesDocument } from '../../record/documents-rules';
import type { ChangeFile } from '../change-contract';
import { changeHref } from '../change-query';
import { RemoveChangeFile, type ChangeFileRef } from './remove-change-file';

const REFUSALS = {
  forbidden: "You don't have access to this document.",
  resource_not_found: 'This file was taken off the change. Reload the page.',
  'document_store.integrity_failed': 'The stored file is damaged. Ask your administrator.',
};

/** The files proposed with a change: they join the member's documents when it is approved. */
export function ChangeFilesTable({
  path,
  files,
  opensAll,
  addedOn,
  edits,
}: {
  /** Where a file's id follows, on this origin. */
  path: string;
  files: readonly ChangeFile[];
  /** Whether the reader opens more than a photo and a signature. */
  opensAll: boolean;
  addedOn: (iso: string) => string;
  /** Set for who proposed the change, while it waits. */
  edits?: ChangeFileRef;
}) {
  return (
    <SectionCard
      title="Documents"
      description={
        opensAll || files.every(({ type }) => replacesDocument(type))
          ? undefined
          : "Opening these needs access your role doesn't include."
      }
      actions={
        edits && (
          <Button
            component={NextLink}
            href={`${changeHref(edits.memberId, edits.changeId)}/documents/new`}
            variant="outlined"
            sx={{ minHeight: 44 }}
          >
            Add document
          </Button>
        )
      }
    >
      {files.length === 0 ? (
        <EmptyState
          title="No documents yet"
          description={
            edits ? 'Add what proves this change.' : 'Who proposed the change adds them.'
          }
        />
      ) : (
        <TableContainer tabIndex={0} role="region" aria-label="Documents table">
          <Table aria-label="Documents" sx={{ minWidth: 720 }}>
            <TableHead>
              <TableRow>
                <TableCell>Document</TableCell>
                <TableCell>Added</TableCell>
                <TableCell>Valid until</TableCell>
                <TableCell>Takes the place of</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {files.map((file) => (
                <TableRow key={file.id}>
                  <TableCell>{documentLabel(file.type)}</TableCell>
                  <TableCell>{addedOn(file.uploadedAt)}</TableCell>
                  <TableCell>
                    {file.expiresOn ? formatBusinessDate(file.expiresOn, 'short') : '—'}
                  </TableCell>
                  <TableCell>
                    {file.replaces.length === 0
                      ? 'Nothing'
                      : file.replaces
                          .map(
                            (old) => `${documentLabel(old.type)} added ${addedOn(old.uploadedAt)}`,
                          )
                          .join(', ')}
                  </TableCell>
                  <TableCell align="right">
                    <Box sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
                      {(opensAll || replacesDocument(file.type)) && (
                        <FileDownload
                          refusals={REFUSALS}
                          path={`${path}/${file.id}`}
                          name={documentName(file, files, addedOn(file.uploadedAt))}
                          fileName={documentLabel(file.type).toLowerCase().replaceAll(' ', '-')}
                        />
                      )}
                      {edits && (
                        <RemoveChangeFile
                          change={edits}
                          documentId={file.id}
                          name={documentName(file, files, addedOn(file.uploadedAt))}
                        />
                      )}
                    </Box>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </SectionCard>
  );
}
