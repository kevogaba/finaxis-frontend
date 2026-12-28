import { randomUUID } from 'node:crypto';
import {
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, readRawBody } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { sendNamed } from '../named.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeImportFinding, FakeMemberImport } from '../state.mts';
import { UUID_PATTERN } from './business-calendar.mts';
import { businessDateOf } from './fiscal-calendar.mts';
import { invalidParameter, required, versionOf } from './members.mts';
import { makerCheckerRequired } from './settings.mts';

/**
 * Members brought in from an older system (platform #549, `MemberImportController`). The check of a
 * file runs after the answer there; here it is done once the import was read while it is VALIDATING,
 * and an APPROVED one is applied the same way, but the fake register doesn't get its members.
 * It makes a few of the platform's checks, enough for a file to pass, to warn and to fail.
 */

const PATH = '/api/v1/member-imports';
const IMPORT = 'member.import';
const APPROVE = 'member.import_approve';
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_FINDINGS = 5000;
const STATUSES: readonly FakeMemberImport['status'][] = [
  'VALIDATING',
  'INVALID',
  'PENDING',
  'APPROVED',
  'REJECTED',
  'WITHDRAWN',
  'APPLIED',
  'FAILED',
];
const OPEN: readonly FakeMemberImport['status'][] = ['VALIDATING', 'PENDING', 'APPROVED'];

/** `ImportRecordType`: each kind of line and its columns, in order. */
const COLUMNS: Readonly<Record<string, readonly string[]>> = {
  MEMBER: [
    ...['member_number', 'member_type', 'status', 'home_branch_code', 'joined_on', 'exited_on'],
    ...['first_name', 'middle_name', 'last_name', 'name', 'date_of_birth', 'gender'],
    ...['marital_status', 'occupation', 'place_of_birth', 'nationality', 'preferred_language'],
    ...['mandate_rule', 'consent_date', 'consent_method', 'exit_reason'],
  ],
  IDENTIFIER: ['member_number', 'identifier_type', 'value', 'expires_on'],
  ADDRESS: [
    ...['member_number', 'address_type', 'line1', 'line2', 'locality', 'region', 'postal_code'],
    'country_code',
  ],
  RELATED_PARTY: [
    ...['member_number', 'kind', 'full_name', 'relationship', 'contact', 'allocation_percent'],
    ...['date_of_birth', 'guardian_name', 'guardian_contact', 'identification_type'],
    'identification_number',
  ],
  EMPLOYMENT: ['member_number', 'employer_code', 'payroll_number', 'from_date', 'to_date'],
  SIGNATORY: ['member_number', 'signatory_member_number', 'role'],
};

const refuse = (status: number, code: string) => problem(status, code, 'Not accepted.');
const numberOf = (memberNumber: string | null) =>
  Number(/(\d+)$/.exec(memberNumber ?? '')?.[1] ?? 0);
const importsOf = ({ state }: RouteContext, access: AccessContext) =>
  (state.memberImports ??= []).filter(
    ({ organisationId }) => organisationId === access.organisation.id,
  );

/** `requireReader`: either code, with its view, for the whole society. */
function reader(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requireAuthority(access, [IMPORT, APPROVE]);
  requireTenantContext(access);
  requirePermission(access, access.tenantPermissions.has(IMPORT) ? IMPORT : APPROVE);
  return access;
}

function found(context: RouteContext, access: AccessContext): FakeMemberImport {
  const id = context.params.import_id ?? '';
  if (!UUID_PATTERN.test(id)) throw invalidParameter('import_id');
  const batch = importsOf(context, access).find((each) => each.id === id);
  if (!batch) throw problem(404, 'resource_not_found', 'Not found.');
  return batch;
}

const countOf = (batch: FakeMemberImport, severity: FakeImportFinding['severity']) =>
  batch.findings.filter((finding) => finding.severity === severity).length;

const wireImport = (batch: FakeMemberImport) => ({
  id: batch.id,
  status: batch.status,
  row_count: batch.rowCount,
  member_count: batch.memberCount,
  error_count: countOf(batch, 'ERROR'),
  warning_count: countOf(batch, 'WARNING'),
  flagged_count: new Set(
    batch.findings.filter(({ severity }) => severity === 'WARNING').map(({ line }) => line),
  ).size,
  proposed_by: batch.proposedBy,
  proposed_at: batch.proposedAt,
  decided_by: batch.decidedBy ?? null,
  decided_at: batch.decidedAt ?? null,
  decision_reason: batch.decisionReason ?? null,
  applied_at: batch.appliedAt ?? null,
  failure_code: batch.failureCode ?? null,
  row_version: batch.rowVersion,
});
const mutationOf = ({ id, status, rowVersion }: FakeMemberImport) => ({
  id,
  status,
  row_version: rowVersion,
});

/** What a check of the file finds, with a few of the platform's rules. */
function review(context: RouteContext, batch: FakeMemberImport): boolean {
  const findings: FakeImportFinding[] = [];
  const add = (line: number, code: string, column: string | null = null) =>
    findings.push({
      line,
      severity: code.endsWith('_missing') ? 'WARNING' : 'ERROR',
      code,
      column,
    });
  const taken = new Set(
    (context.state.members ?? [])
      .filter(({ organisationId }) => organisationId === batch.organisationId)
      .map(({ memberNumber }) => numberOf(memberNumber)),
  );
  const rows = (batch.content ?? '')
    .split(/\r?\n/)
    .map((text, index) => ({ line: index + 1, cells: text.split(',').map((cell) => cell.trim()) }))
    .filter(({ cells }) => cells.some((cell) => cell !== '') && !cells[0]?.startsWith('#'));
  const members = new Map<string, number>();
  for (const { line, cells } of rows) {
    const [type = '', memberNumber = ''] = cells;
    const columns = COLUMNS[type];
    if (!columns) add(line, 'unknown_record_type');
    else if (cells.length - 1 > columns.length) add(line, 'too_many_columns');
    else if (memberNumber === '') add(line, 'required', 'member_number');
    else if (!/^\d+$/.test(memberNumber)) add(line, 'invalid_value', 'member_number');
    else if (type === 'MEMBER') {
      if (members.has(memberNumber)) add(line, 'member_number_repeated', 'member_number');
      else if (taken.has(Number(memberNumber))) add(line, 'member_number_taken', 'member_number');
      members.set(memberNumber, line);
    }
  }
  const phones = new Set<string>();
  for (const { line, cells } of rows) {
    const [type = '', memberNumber = '', kind] = cells;
    if (type === 'MEMBER' || !COLUMNS[type] || !/^\d+$/.test(memberNumber)) continue;
    if (!members.has(memberNumber)) add(line, 'member_not_in_file', 'member_number');
    if (type === 'IDENTIFIER' && kind === 'PHONE') phones.add(memberNumber);
  }
  for (const [memberNumber, line] of members) {
    if (!phones.has(memberNumber)) add(line, 'phone_missing');
  }
  if (members.size === 0) add(0, 'file_has_no_members');
  findings.sort((a, b) => a.severity.localeCompare(b.severity) || a.line - b.line);
  batch.findings = findings;
  batch.rowCount = rows.length;
  batch.memberCount = members.size;
  batch.highestNumber = members.size > 0 ? Math.max(...[...members.keys()].map(Number)) : null;
  return countOf(batch, 'ERROR') === 0;
}

/** What the platform's jobs do after the answer. The file is destroyed once nothing needs it. */
function work(context: RouteContext, batch: FakeMemberImport): void {
  const passes = review(context, batch);
  if (batch.status === 'VALIDATING') {
    batch.status = passes ? 'PENDING' : 'INVALID';
  } else if (passes) {
    batch.status = 'APPLIED';
    batch.appliedAt = new Date().toISOString();
  } else {
    batch.status = 'FAILED';
    batch.failureCode = 'validation_failed';
  }
  batch.rowVersion += 1;
  if (batch.status !== 'PENDING') delete batch.content;
}

const ACTS = {
  approve: { code: APPROVE, from: ['PENDING'], to: 'APPROVED' },
  reject: { code: APPROVE, from: ['PENDING'], to: 'REJECTED' },
  withdraw: { code: IMPORT, from: OPEN, to: 'WITHDRAWN' },
} as const;

function act(verb: keyof typeof ACTS) {
  return async (context: RouteContext): Promise<void> => {
    const { code, from, to } = ACTS[verb];
    const access = requireContext(context);
    requireAuthority(access, [code]);
    if (!UUID_PATTERN.test(context.params.import_id ?? '')) throw invalidParameter('import_id');
    const raw = await readBody(context.req);
    const body = objectBody(raw, ['row_version', ...(verb === 'reject' ? ['reason'] : [])]);
    const rowVersion = versionOf(body);
    const reason = verb === 'reject' ? required(body.reason, 500) : null;
    requireTenantContext(access);
    sendIdempotent(context, raw, () => {
      requirePermission(access, code);
      const batch = found(context, access);
      if (!from.some((status) => status === batch.status)) {
        throw refuse(409, 'member.import_not_open');
      }
      if (batch.rowVersion !== rowVersion) throw refuse(409, 'member.import_stale');
      const own = batch.proposedBy === access.membership.userId;
      if (verb === 'withdraw') {
        if (!own) throw refuse(403, 'member.import_not_author');
      } else if (
        own &&
        makerCheckerRequired(
          context.state,
          access.organisation.id,
          'require_maker_checker_for_member_import',
        )
      ) {
        throw refuse(403, 'member.import_checker_is_author');
      }
      batch.status = to;
      batch.decidedBy = access.membership.userId;
      batch.decidedAt = new Date().toISOString();
      if (reason !== null) batch.decisionReason = reason;
      batch.rowVersion += 1;
      if (to !== 'APPROVED') delete batch.content;
      return mutationOf(batch);
    });
  };
}

function sendCsv({ res }: RouteContext, name: string, lines: readonly string[]): void {
  res.writeHead(200, {
    'Content-Type': 'text/csv;charset=UTF-8',
    'Content-Disposition': `attachment; filename="${name}"`,
    'Cache-Control': 'no-store',
    'X-Request-Id': randomUUID(),
  });
  res.end(lines.map((line) => `${line}\r\n`).join(''));
}

export const memberImportRoutes: Route[] = [
  route('POST', PATH, async (context) => {
    const access = requireContext(context);
    requireAuthority(access, [IMPORT]);
    // `consumes = text/csv`, whatever its parameters.
    if (!(context.req.headers['content-type'] ?? '').startsWith('text/csv')) {
      throw refuse(415, 'unsupported_media_type');
    }
    const file = await readRawBody(context.req);
    if (file.length > MAX_BYTES) throw refuse(413, 'request_body_too_large');
    requireTenantContext(access);
    sendIdempotent(
      context,
      file.toString('base64'),
      () => {
        requirePermission(access, IMPORT);
        if (businessDateOf(context.state, access.organisation.id) === null) {
          throw refuse(409, 'member.business_date_missing');
        }
        if (file.length === 0) throw refuse(422, 'document_store.empty');
        const content = file.toString('utf8');
        if (content.includes('\uFFFD') || content.includes('\0')) {
          throw refuse(422, 'document_store.content_mismatch');
        }
        if (importsOf(context, access).some(({ status }) => OPEN.includes(status))) {
          throw refuse(409, 'member.import_already_open');
        }
        const batch: FakeMemberImport = {
          id: randomUUID(),
          organisationId: access.organisation.id,
          status: 'VALIDATING',
          rowCount: 0,
          memberCount: 0,
          highestNumber: null,
          findings: [],
          content,
          proposedBy: access.membership.userId,
          proposedAt: new Date().toISOString(),
          rowVersion: 0,
        };
        (context.state.memberImports ??= []).push(batch);
        return mutationOf(batch);
      },
      201,
    );
  }),

  route('GET', PATH, (context) => {
    const access = reader(context);
    const status = context.query.get('status');
    if (status && !STATUSES.some((known) => known === status)) throw invalidParameter('status');
    const batches = importsOf(context, access)
      .filter((batch) => !status || batch.status === status)
      .sort((a, b) => b.proposedAt.localeCompare(a.proposedAt));
    const page = pageOf(batches, context.query);
    sendNamed(context, { ...page, items: page.items.map(wireImport) });
  }),

  route('GET', `${PATH}/template`, (context) => {
    reader(context);
    sendCsv(
      context,
      'member-import-template.csv',
      Object.entries(COLUMNS).map(([type, columns]) => `#${type},${columns.join(',')}`),
    );
  }),

  route('GET', `${PATH}/:import_id`, (context) => {
    const access = reader(context);
    const batch = found(context, access);
    const numbers = (context.state.members ?? [])
      .filter(({ organisationId }) => organisationId === access.organisation.id)
      .map(({ memberNumber }) => numberOf(memberNumber));
    sendNamed(context, {
      batch: wireImport(batch),
      highest_legacy_number: batch.highestNumber,
      next_member_number: Math.max(0, ...numbers) + 1,
    });
    if (batch.status === 'VALIDATING' || batch.status === 'APPROVED') work(context, batch);
  }),

  route('GET', `${PATH}/:import_id/report`, (context) => {
    const access = reader(context);
    const batch = found(context, access);
    if (batch.status === 'VALIDATING') throw refuse(409, 'member.import_not_validated');
    sendCsv(context, `member-import-${batch.id}.csv`, [
      'line,severity,code,column',
      ...batch.findings
        .slice(0, MAX_FINDINGS)
        .map(({ line, severity, code, column }) => [line, severity, code, column ?? ''].join(',')),
    ]);
  }),

  route('POST', `${PATH}/:import_id/approve`, act('approve')),
  route('POST', `${PATH}/:import_id/reject`, act('reject')),
  route('POST', `${PATH}/:import_id/withdraw`, act('withdraw')),
];
