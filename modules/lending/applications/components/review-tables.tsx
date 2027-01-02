import type { ReactNode } from 'react';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { StatusChip } from '@/components/data-display/status-chip';
import { formatInstant } from '@/lib/format';
import { Under } from '../../loans/components/loan-table';
import { formatMoney, percent, SECURITY_LABELS } from '../../products/loan-product-rules';
import type {
  Application,
  Appraisal,
  Finances,
  LoanDocument,
  ReviewedStage,
  SecurityCheck,
} from '../application-contract';
import {
  CHECK_NAMES,
  findingCells,
  PAPER_LABELS,
  paperSummary,
  REVIEW_STAGE_LABELS,
  securityText,
  SOURCE_NAMES,
  STAGE_STATUS_LABELS,
  STAGE_TONES,
  takingPart,
} from '../application-rules';

function Region({ name, width, children }: { name: string; width: number; children: ReactNode }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label={`${name} table`}>
      <Table aria-label={name} sx={{ minWidth: width }}>
        {children}
      </Table>
    </TableContainer>
  );
}

function Heads({ labels }: { labels: readonly string[] }) {
  return (
    <TableHead>
      <TableRow>
        {labels.map((label) => (
          <TableCell key={label}>{label}</TableCell>
        ))}
      </TableRow>
    </TableHead>
  );
}

const at = (instant: string | null, timeZone: string) => {
  if (instant === null) return '—';
  const { date, time } = formatInstant(instant, timeZone);
  return `${date}, ${time}`;
};

interface Told {
  /** "You", a name, or a short id. */
  person: (id: string) => string;
  timeZone: string;
}

/** The steps of the round the application is in, in order. */
export function StageTable({
  stages,
  timeZone,
}: Pick<Told, 'timeZone'> & { stages: readonly ReviewedStage[] }) {
  return (
    <Region name="Steps" width={560}>
      <Heads labels={['Step', 'Decided so far', 'Where it is', 'Since']} />
      <TableBody>
        {stages.map((stage) => (
          <TableRow key={stage.id}>
            <TableCell component="th" scope="row">
              {REVIEW_STAGE_LABELS[stage.type]}
            </TableCell>
            <TableCell>{`${stage.decisions.length} of ${stage.quorum}`}</TableCell>
            <TableCell>
              <StatusChip
                value={stage.status}
                label={STAGE_STATUS_LABELS[stage.status]}
                tone={STAGE_TONES[stage.status]}
              />
            </TableCell>
            <TableCell>{at(stage.closedAt ?? stage.openedAt, timeZone)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Region>
  );
}

/** Who did what, the latest first, in every round. */
export function PeopleTable({
  parts,
  currencyCode,
  person,
  timeZone,
}: Told & { parts: ReturnType<typeof takingPart>; currencyCode: Application['currencyCode'] }) {
  return (
    <Region name="Who took part" width={640}>
      <Heads labels={['Person', 'What they did', 'What they wrote', 'When']} />
      <TableBody>
        {parts.map((part) => (
          <TableRow key={part.key}>
            <TableCell component="th" scope="row">
              {person(part.by)}
            </TableCell>
            <TableCell>
              {part.did}
              {part.amount !== null && <Under>{formatMoney(part.amount, currencyCode)}</Under>}
              {part.overridden.length > 0 && (
                <Under>{`In spite of: ${part.overridden.join(', ')}`}</Under>
              )}
            </TableCell>
            <TableCell sx={{ overflowWrap: 'anywhere' }}>{part.reason ?? '—'}</TableCell>
            <TableCell>{at(part.at, timeZone)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Region>
  );
}

/** Every rule the loan is checked against, with what the member has. */
export function FindingTable({ appraisal }: { appraisal: Appraisal }) {
  return (
    <Region name="Checks" width={760}>
      <Heads labels={['Check', 'Asks for', 'The member has', 'Result']} />
      <TableBody>
        {appraisal.findings.map((finding) => {
          const { asks, has } = findingCells(finding, appraisal);
          return (
            <TableRow key={finding.rule}>
              <TableCell component="th" scope="row">
                {CHECK_NAMES[finding.rule]}
                <Under>{SOURCE_NAMES[finding.source]}</Under>
              </TableCell>
              <TableCell>{asks}</TableCell>
              <TableCell>{has}</TableCell>
              <TableCell>
                <StatusChip
                  value={finding.passed ? 'PASSED' : 'FAILED'}
                  label={finding.passed ? 'Passed' : 'Not passed'}
                  tone={finding.passed ? 'success' : 'error'}
                />
                {!finding.passed && (
                  <Under>
                    {finding.overridable
                      ? 'Can be approved all the same, with a reason'
                      : 'Nobody can set this aside'}
                  </Under>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Region>
  );
}

const SECURITY_CHIPS = {
  MET: { label: 'Enough', tone: 'success' },
  NOT_MET: { label: 'Not enough', tone: 'error' },
  NOT_AVAILABLE: { label: 'Can’t be confirmed', tone: 'warning' },
} as const;

export function SecurityTable({ security }: { security: SecurityCheck['security'] }) {
  return (
    <Region name="Security" width={560}>
      <Heads labels={['Security', 'Part of the loan', 'Where it stands']} />
      <TableBody>
        {security.map((each) => (
          <TableRow key={each.kind}>
            <TableCell component="th" scope="row">
              {SECURITY_LABELS[each.kind]}
            </TableCell>
            <TableCell>{percent(each.coverPercent)}</TableCell>
            <TableCell>
              <StatusChip value={each.state} {...SECURITY_CHIPS[each.state]} />
              <Under>{securityText(each)}</Under>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Region>
  );
}

export function PaperTable({
  papers,
  person,
  timeZone,
  rowActions,
}: Told & { papers: readonly LoanDocument[]; rowActions: (paper: LoanDocument) => ReactNode }) {
  return (
    <Region name="Papers" width={620}>
      <Heads labels={['Paper', 'Added', 'Actions']} />
      <TableBody>
        {papers.map((paper) => (
          <TableRow key={paper.id}>
            <TableCell component="th" scope="row">
              {PAPER_LABELS[paper.type]}
              <Under>{paperSummary(paper)}</Under>
            </TableCell>
            <TableCell>
              {at(paper.addedAt, timeZone)}
              <Under>{person(paper.addedBy)}</Under>
            </TableCell>
            <TableCell>{rowActions(paper) ?? '—'}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Region>
  );
}

/** What the applicant owes elsewhere. */
export function OtherLoanTable({
  loans,
  currencyCode,
}: {
  loans: NonNullable<Finances['otherLoans']>;
  currencyCode: string;
}) {
  return (
    <Region name="Other loans" width={480}>
      <Heads labels={['Who lent it', 'Still owed', 'Each month']} />
      <TableBody>
        {loans.map((loan, index) => (
          // Nothing tells two loans of one lender apart, and the list never changes in place.
          <TableRow key={index}>
            <TableCell component="th" scope="row" sx={{ overflowWrap: 'anywhere' }}>
              {loan.lender}
            </TableCell>
            <TableCell>{formatMoney(loan.outstanding, currencyCode)}</TableCell>
            <TableCell>{formatMoney(loan.monthlyInstalment, currencyCode)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Region>
  );
}
