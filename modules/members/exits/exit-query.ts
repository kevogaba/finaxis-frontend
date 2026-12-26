import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { DEFAULT_REGISTER_PAGE_SIZE } from '../register/member-query';

/** The exits of one member, on their record. */
export const exitsHref = (memberId: string) => `/members/${memberId}/exits`;
export const newExitHref = (memberId: string) => `${exitsHref(memberId)}/new`;

/** What an exit can need, one for each kind, as the address of its form names it. */
export const EVIDENCE_ITEMS = ['signed-form', 'death-record', 'resolution'] as const;
export type EvidenceItem = (typeof EVIDENCE_ITEMS)[number];

/** Where the open exit's evidence is added. A member has one open exit at most. */
export const evidenceHref = (memberId: string, item: EvidenceItem) =>
  `${exitsHref(memberId)}/evidence/${item}`;

export const EXIT_KINDS = ['VOLUNTARY', 'DECEASED', 'EXPELLED'] as const;
export type ExitKind = (typeof EXIT_KINDS)[number];

/** Every exit of the society. */
export const EXITS_PATH = '/members/exits';
export const EXIT_STATUSES = ['REQUESTED', 'COMPLETED', 'WITHDRAWN'] as const;

export interface ExitQuery {
  /** Always one: the platform lists one at a time. */
  status: (typeof EXIT_STATUSES)[number];
  kind?: ExitKind;
  /** Those with a request to withdraw them that waits. Only an open exit can have one. */
  waiting?: 'withdrawal';
  page: number;
  size: number;
}

/** URL to validated query: the open exits unless it names another status. */
export function parseExitQuery(params: URLSearchParams): ExitQuery {
  const query: ExitQuery = {
    status: EXIT_STATUSES.find((value) => value === params.get('status')) ?? 'REQUESTED',
    ...parsePaging(params, DEFAULT_REGISTER_PAGE_SIZE),
  };
  const kind = EXIT_KINDS.find((value) => value === params.get('kind'));
  if (kind) query.kind = kind;
  if (query.status === 'REQUESTED' && params.get('waiting') === 'withdrawal') {
    query.waiting = 'withdrawal';
  }
  return query;
}

export const exitQueuePath = ({ status, kind, waiting, page, size }: ExitQuery) =>
  `/api/v1/member-exits${toQueryString({ status, kind, withdrawal_pending: waiting && 'true', page, size })}`;
