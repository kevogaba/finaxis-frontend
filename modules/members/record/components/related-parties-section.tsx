import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { SectionCard } from '@/components/data-display/section-card';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { formatBusinessDate } from '@/lib/format';
import type { RelatedParty } from '../member-record-contract';
import { identifierTypeLabel, nomineeShareTotal, partiesOfKind } from '../member-record-rules';

interface Column {
  label: string;
  value: (party: RelatedParty) => string | null;
}

const joined = (parts: readonly (string | null)[], separator: string) =>
  parts.filter(Boolean).join(separator) || null;

const WHO: readonly Column[] = [
  { label: 'Name', value: (party) => party.fullName },
  { label: 'Relationship', value: (party) => party.relationship },
];
const CONTACT: Column = { label: 'Contact', value: (party) => party.contact };
const MORE: readonly Column[] = [
  {
    label: 'Date of birth',
    value: (party) => (party.dateOfBirth ? formatBusinessDate(party.dateOfBirth, 'short') : null),
  },
  {
    label: 'Identification',
    value: (party) =>
      party.identificationType === null
        ? party.identificationNumber
        : joined([identifierTypeLabel(party.identificationType), party.identificationNumber], ' '),
  },
  {
    label: 'Guardian',
    value: (party) => joined([party.guardianName, party.guardianContact], ', '),
  },
];

/** The columns that hold something for at least one person, after who they are and their contact. */
function columnsFor(parties: readonly RelatedParty[], kind: string): readonly Column[] {
  const share: Column = {
    label: 'Share',
    value: (party) => party.allocationPercent && `${party.allocationPercent}%`,
  };
  return [
    ...WHO,
    ...(kind === 'NOMINEE' ? [share] : []),
    CONTACT,
    ...MORE.filter((column) => parties.some((party) => column.value(party) !== null)),
  ];
}

const KINDS: readonly { kind: string; title: string }[] = [
  { kind: 'NEXT_OF_KIN', title: 'Next of kin' },
  { kind: 'NOMINEE', title: 'Nominees' },
  { kind: 'BENEFICIARY', title: 'Beneficiaries' },
];

interface RelatedPartiesSectionsProps {
  parties: readonly RelatedParty[];
  /** What a draft's author can do with a whole kind, and with one person; nothing for anyone else. */
  cardAction?: (kind: string) => ReactNode;
  rowActions?: (party: RelatedParty) => ReactNode;
}

/** A member's next of kin, nominees and beneficiaries, each in its own card, then any kind the
 * platform adds: nobody recorded is ever left out. */
export function RelatedPartiesSections({
  parties,
  cardAction,
  rowActions,
}: RelatedPartiesSectionsProps) {
  const others = [...new Set(parties.map((party) => party.kind))]
    .filter((kind) => !KINDS.some((known) => known.kind === kind))
    .map((kind) => ({ kind, title: humanizeEnum(kind) }));
  return [...KINDS, ...others].map(({ kind, title }) => {
    const people = partiesOfKind(parties, kind);
    const columns = columnsFor(people, kind);
    return (
      <SectionCard
        key={kind}
        title={title}
        actions={cardAction?.(kind)}
        description={
          kind === 'NOMINEE' && people.length > 0
            ? `Shares come to ${nomineeShareTotal(people)}%.`
            : undefined
        }
      >
        {people.length === 0 ? (
          <Box sx={{ px: 4, py: 4 }}>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              None recorded.
            </Typography>
          </Box>
        ) : (
          <TableContainer tabIndex={0} role="region" aria-label={`${title} table`}>
            <Table
              aria-label={title}
              sx={{ minWidth: (rowActions ? 116 : 140) * columns.length + (rowActions ? 250 : 0) }}
            >
              <TableHead>
                <TableRow>
                  {columns.map(({ label }) => (
                    <TableCell key={label}>{label}</TableCell>
                  ))}
                  {rowActions && <TableCell align="right">Actions</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {people.map((party) => (
                  <TableRow key={party.id}>
                    {columns.map(({ label, value }) => (
                      <TableCell key={label} sx={{ overflowWrap: 'anywhere' }}>
                        {value(party) ?? '—'}
                      </TableCell>
                    ))}
                    {rowActions && <TableCell align="right">{rowActions(party)}</TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </SectionCard>
    );
  });
}
