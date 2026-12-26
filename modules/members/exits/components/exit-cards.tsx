import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { DescriptionList } from '@/components/data-display/description-list';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate, formatInstant } from '@/lib/format';
import { FileDownload } from '../../record/components/file-download';
import { DOCUMENT_REFUSALS } from '../../record/documents-rules';
import type { MemberExit } from '../exit-contract';
import { evidenceHref } from '../exit-query';
import { evidenceNeeds, EVIDENCE_LABELS, exitKindLabel, noticeLeft } from '../exit-rules';

interface People {
  /** Names who an id is: the platform names nobody (MG-22). */
  person: (id: string) => string;
  timeZone: string;
}

function Beneath({ children }: { children: ReactNode }) {
  return (
    <Box component="span" sx={{ display: 'block', color: 'text.secondary' }}>
      {children}
    </Box>
  );
}

/** Why the member leaves, and when. */
export function ExitCard({ exit, person, timeZone }: People & { exit: MemberExit }) {
  const left = noticeLeft(exit);
  return (
    <SectionCard title="Open exit">
      <DescriptionList
        items={[
          { label: 'Why they leave', value: exitKindLabel(exit.kind) },
          {
            label: 'Takes effect on',
            value: `${formatBusinessDate(exit.effectiveOn, 'short')}${left ? ` (${left})` : ''}`,
          },
          ...(exit.kind === 'VOLUNTARY'
            ? [{ label: 'Notice given on', value: formatBusinessDate(exit.noticeGivenOn, 'short') }]
            : []),
          { label: 'Status before', value: <StatusChip value={exit.previousStatus} /> },
          {
            label: 'Recorded by',
            value: `${person(exit.requestedBy)}, ${formatInstant(exit.requestedAt, timeZone).date}`,
          },
        ]}
      />
    </SectionCard>
  );
}

/** What proves the exit, and whether it is there. */
export function EvidenceCard({
  exit,
  adds,
  opens,
}: {
  exit: MemberExit;
  /** Whether this person adds the evidence. */
  adds: boolean;
  /** Whether this person opens a member's files. */
  opens: boolean;
}) {
  const evidence = evidenceNeeds(exit);
  if (evidence === null) return null;
  const { item, held, needed } = evidence;
  const { label, add, replace } = EVIDENCE_LABELS[item];
  const documentId = exit.signedFormDocumentId ?? exit.deathRecordDocumentId;
  return (
    <SectionCard
      title="Evidence"
      actions={
        adds && (
          <Button
            component={NextLink}
            href={evidenceHref(exit.memberId, item)}
            variant="outlined"
            size="small"
          >
            {held ? replace : add}
          </Button>
        )
      }
    >
      <DescriptionList
        columns={1}
        items={[
          {
            label,
            value: held ? (
              item === 'resolution' ? (
                exit.resolutionReference
              ) : opens && documentId !== null ? (
                <FileDownload
                  refusals={DOCUMENT_REFUSALS}
                  path={`/api/tenant/members/${exit.memberId}/documents/${documentId}`}
                  name={label.toLowerCase()}
                  fileName={item}
                />
              ) : (
                'On record. Opening it needs access your role doesn’t include.'
              )
            ) : needed ? (
              'Not added yet. The exit can’t be completed without it.'
            ) : (
              'Not added. This institution doesn’t need one.'
            ),
          },
        ]}
      />
    </SectionCard>
  );
}

const OUTCOMES: Readonly<Record<string, string>> = {
  REJECTED: 'Rejected',
  TAKEN_BACK: 'Taken back',
};

/** The request to withdraw the exit that waits, and those that went nowhere, the newest first. */
export function WithdrawalsCard({ exit, person, timeZone }: People & { exit: MemberExit }) {
  const rows = [
    ...(exit.withdrawal ? [{ ...exit.withdrawal, outcome: 'PENDING', decided: null }] : []),
    ...exit.droppedCancellations.map((dropped) => ({
      ...dropped,
      decided: { by: dropped.decidedBy, at: dropped.decidedAt, reason: dropped.rejectionReason },
    })),
  ];
  if (rows.length === 0) return null;
  const on = (iso: string) => formatInstant(iso, timeZone).date;
  return (
    <SectionCard title="Requests to withdraw it">
      <TableContainer tabIndex={0} role="region" aria-label="Requests to withdraw it table">
        <Table aria-label="Requests to withdraw it" sx={{ minWidth: 640 }}>
          <TableHead>
            <TableRow>
              <TableCell>Why</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Asked by</TableCell>
              <TableCell>Closed by</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.requestedAt}>
                <TableCell sx={{ overflowWrap: 'anywhere', maxWidth: 320 }}>
                  {row.reason ?? '—'}
                </TableCell>
                <TableCell sx={{ overflowWrap: 'anywhere', maxWidth: 280 }}>
                  <StatusChip value={row.outcome} label={OUTCOMES[row.outcome]} />
                  {row.decided?.reason && <Beneath>{row.decided.reason}</Beneath>}
                </TableCell>
                <TableCell>
                  {person(row.requestedBy)}
                  <Beneath>{on(row.requestedAt)}</Beneath>
                </TableCell>
                <TableCell>
                  {row.decided ? (
                    <>
                      {person(row.decided.by)}
                      <Beneath>{on(row.decided.at)}</Beneath>
                    </>
                  ) : (
                    '—'
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </SectionCard>
  );
}

/** Every exit of the member, the newest first. */
export function MemberExitsTable({
  exits,
  person,
  timeZone,
}: People & { exits: readonly MemberExit[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Exits table">
      <Table aria-label="Exits" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Why they leave</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Takes effect on</TableCell>
            <TableCell>Recorded by</TableCell>
            <TableCell>Closed by</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {exits.map((exit) => (
            <TableRow key={exit.id}>
              <TableCell sx={{ overflowWrap: 'anywhere', maxWidth: 280 }}>
                {exitKindLabel(exit.kind)}
                {exit.resolutionReference && <Beneath>{exit.resolutionReference}</Beneath>}
              </TableCell>
              <TableCell sx={{ overflowWrap: 'anywhere', maxWidth: 280 }}>
                <StatusChip value={exit.status} />
                {exit.status === 'WITHDRAWN' && exit.withdrawal?.reason && (
                  <Beneath>{exit.withdrawal.reason}</Beneath>
                )}
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {formatBusinessDate(exit.effectiveOn, 'short')}
              </TableCell>
              <TableCell>
                {person(exit.requestedBy)}
                <Beneath>{formatInstant(exit.requestedAt, timeZone).date}</Beneath>
              </TableCell>
              <TableCell>
                {exit.decidedBy && exit.decidedAt ? (
                  <>
                    {person(exit.decidedBy)}
                    <Beneath>{formatInstant(exit.decidedAt, timeZone).date}</Beneath>
                  </>
                ) : (
                  <Typography component="span" variant="body2">
                    —
                  </Typography>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

/** Everybody an exit names, for their names to be read once. */
export const peopleOf = (exits: readonly MemberExit[]): (string | null)[] =>
  exits.flatMap((exit) => [
    exit.requestedBy,
    exit.decidedBy,
    exit.withdrawal?.requestedBy ?? null,
    ...exit.droppedCancellations.flatMap((dropped) => [dropped.requestedBy, dropped.decidedBy]),
  ]);
