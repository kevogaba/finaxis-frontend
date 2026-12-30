import { randomUUID } from 'node:crypto';
import {
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { recordAuditEvent } from '../audit-log.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeFileLayout, FakeFileProfile } from '../state.mts';
import { UUID_PATTERN } from './business-calendar.mts';

/**
 * How each bank, mobile-money provider and employer lays out its files (platform #568, V113,
 * `FileProfileController`, `FileLayoutRules`). Mirrors the platform's status codes and check order:
 * the permission, the code, the name, the layout, and last the code's uniqueness.
 */

const PATH = '/api/v1/tenant/payment-file-profiles';
const VIEW = 'settlement_account.view';
const MANAGE = 'file_profile.manage';
const KINDS = ['STATEMENT', 'PAYOUT_BATCH', 'CHECKOFF_SCHEDULE', 'CHECKOFF_REMITTANCE'] as const;
const FORMATS = ['CSV', 'CAMT_053', 'MT940'] as const;
const STATUSES = ['ACTIVE', 'RETIRED'] as const;

const REQUIRED: Record<FakeFileProfile['kind'], string[]> = {
  STATEMENT: ['BOOKED_DATE', 'REFERENCE'],
  PAYOUT_BATCH: ['ACCOUNT', 'AMOUNT', 'REFERENCE'],
  CHECKOFF_SCHEDULE: ['PAYROLL_NUMBER', 'AMOUNT'],
  CHECKOFF_REMITTANCE: ['PAYROLL_NUMBER', 'AMOUNT'],
};
const OPTIONAL: Record<FakeFileProfile['kind'], string[]> = {
  STATEMENT: [
    ...['VALUE_DATE', 'AMOUNT', 'MONEY_IN', 'MONEY_OUT', 'DIRECTION', 'BALANCE', 'STATUS'],
    ...['DETAILS', 'COUNTERPARTY', 'MEMBER_NUMBER'],
  ],
  PAYOUT_BATCH: [
    ...['SEQUENCE', 'BENEFICIARY_NAME', 'BANK_CODE', 'BRANCH_CODE', 'PURPOSE', 'FIXED_TEXT'],
  ],
  CHECKOFF_SCHEDULE: ['MEMBER_NAME', 'EMPLOYER_CODE', 'PERIOD', 'FIXED_TEXT'],
  CHECKOFF_REMITTANCE: ['MEMBER_NAME', 'REASON'],
};

const malformed = () => problem(400, 'invalid_json', 'Malformed request body.');
const layoutInvalid = (detail: string) =>
  problem(422, 'payments.file_profile_layout_invalid', detail);

const wire = ({
  organisationId: _organisationId,
  createdAt,
  rowVersion,
  ...profile
}: FakeFileProfile) => ({
  ...profile,
  created_at: createdAt,
  row_version: rowVersion,
});

const profilesOf = (access: AccessContext): FakeFileProfile[] =>
  (access.state.fileProfiles ??= []).filter(
    (profile) => profile.organisationId === access.organisation.id,
  );

function findProfile(access: AccessContext, id: string): FakeFileProfile {
  const profile = profilesOf(access).find((candidate) => candidate.id === id);
  if (!profile) throw problem(404, 'resource_not_found', 'File profile not found.');
  return profile;
}

function profileId({ params }: RouteContext): string {
  const id = params.file_profile_id ?? '';
  if (!UUID_PATTERN.test(id)) throw problem(400, 'invalid_parameter', 'Invalid file_profile_id.');
  return id;
}

function reader(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  requirePermission(access, VIEW);
  return access;
}

function writer(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requireAuthority(access, [MANAGE]);
  requireTenantContext(access);
  requirePermission(access, MANAGE);
  return access;
}

function listProfiles(context: RouteContext): void {
  const { query, res } = context;
  const filter = (name: string, values: readonly string[]) => {
    const value = query.get(name);
    if (value !== null && !values.includes(value)) {
      throw problem(400, 'invalid_parameter', `Invalid ${name}.`);
    }
    return value;
  };
  const kind = filter('kind', KINDS);
  const status = filter('status', STATUSES);
  const matching = profilesOf(reader(context))
    .filter(
      (profile) =>
        (kind === null || profile.kind === kind) && (status === null || profile.status === status),
    )
    .sort((a, b) => a.code.localeCompare(b.code));
  sendJson(res, 200, pageOf(matching.map(wire), query));
}

function getProfile(context: RouteContext): void {
  const id = profileId(context);
  sendJson(context.res, 200, wire(findProfile(reader(context), id)));
}

const shortText = (value: string | null) =>
  value !== null && value.trim() !== '' && value.length <= 100;
const distinct = (values: readonly unknown[]) => new Set(values).size === values.length;

/** `FileLayoutRules`, in its order. */
function checkLayout(kind: FakeFileProfile['kind'], layout: FakeFileLayout): void {
  const { columns, has_header: hasHeader } = layout;
  const meanings = columns.map(({ meaning }) => meaning);
  const named = meanings.filter((meaning) => meaning !== 'FIXED_TEXT');
  const allowed = [...REQUIRED[kind], ...OPTIONAL[kind]];
  if (
    columns.length > 60 ||
    !distinct(named) ||
    !REQUIRED[kind].every((meaning) => meanings.includes(meaning)) ||
    !meanings.every((meaning) => allowed.includes(meaning))
  ) {
    throw layoutInvalid('The columns are not right for this kind of file.');
  }
  const written = kind === 'PAYOUT_BATCH' || kind === 'CHECKOFF_SCHEDULE';
  const headers = columns.map(({ header }) => header);
  const positions = columns.map(({ position }) => position);
  const placed = hasHeader
    ? headers.every(shortText) && distinct(headers) && positions.every((place) => place === null)
    : headers.every((header) => header === null) &&
      (written
        ? positions.every((place) => place === null)
        : distinct(positions) &&
          positions.every((place) => place !== null && place >= 1 && place <= 200));
  if (!placed) throw layoutInvalid('The columns are not placed right.');
  if (!columns.every(({ meaning, text }) => shortText(text) === (meaning === 'FIXED_TEXT'))) {
    throw layoutInvalid('A fixed text is missing.');
  }
  if (
    layout.skip_lines > 100 ||
    layout.footer_lines > 100 ||
    !['.', ','].includes(layout.decimal_separator) ||
    layout.group_separator === layout.decimal_separator
  ) {
    throw layoutInvalid('The numbers are not right.');
  }
  const has = (meaning: string) => meanings.includes(meaning);
  const direction = !has('AMOUNT')
    ? has('MONEY_IN') && has('MONEY_OUT') && !has('DIRECTION') && 'TWO_COLUMNS'
    : !has('MONEY_IN') && !has('MONEY_OUT') && (has('DIRECTION') ? 'CODE' : 'SIGNED');
  const codes = [layout.in_codes, layout.out_codes];
  if (
    layout.direction !== (kind === 'STATEMENT' ? direction : null) ||
    !codes.every((list) => list.length > 0 === (layout.direction === 'CODE')) ||
    !distinct(codes.flat()) ||
    layout.accepted_statuses.length > 0 !== has('STATUS')
  ) {
    throw layoutInvalid('The direction is not right.');
  }
  if ((layout.date_format !== null) !== (kind === 'STATEMENT')) {
    throw layoutInvalid('The date format is not right.');
  }
}

function layoutField(value: unknown): FakeFileLayout | null {
  if (value === undefined || value === null) return null;
  const body = objectBody(value, [
    ...['columns', 'delimiter', 'encoding', 'has_header', 'skip_lines', 'footer_lines'],
    ...['date_format', 'decimal_separator', 'group_separator', 'direction', 'in_codes'],
    ...['out_codes', 'accepted_statuses'],
  ]);
  const { columns, delimiter, encoding, has_header: hasHeader } = body;
  if (
    !Array.isArray(columns) ||
    typeof hasHeader !== 'boolean' ||
    !['COMMA', 'SEMICOLON', 'TAB'].includes(String(delimiter)) ||
    !['UTF_8', 'WINDOWS_1252'].includes(String(encoding)) ||
    typeof body.skip_lines !== 'number' ||
    typeof body.footer_lines !== 'number'
  ) {
    throw malformed();
  }
  for (const column of columns) objectBody(column, ['meaning', 'header', 'position', 'text']);
  return body as unknown as FakeFileLayout;
}

async function createProfile(context: RouteContext): Promise<void> {
  const body = objectBody(await readBody(context.req), [
    ...['code', 'name', 'kind', 'format', 'layout'],
  ]);
  const code = stringField(body, 'code', { required: true }) ?? '';
  const name = stringField(body, 'name', { required: true }) ?? '';
  const kind = KINDS.find((value) => value === body.kind);
  const format = FORMATS.find((value) => value === body.format);
  if (!kind || !format) throw malformed();
  const layout = layoutField(body.layout);
  const access = writer(context);
  sendIdempotent(
    context,
    body,
    () => {
      if (!/^[A-Z][A-Z0-9_]{0,39}$/.test(code)) {
        throw problem(422, 'payments.code_invalid', 'The code is not valid.');
      }
      if (name.trim() === '' || name.length > 200) {
        throw problem(422, 'payments.name_invalid', 'The name is not valid.');
      }
      if (format !== 'CSV') {
        if (kind !== 'STATEMENT' || layout) {
          throw layoutInvalid('A standard format is a statement without a layout.');
        }
      } else if (layout) checkLayout(kind, layout);
      else throw layoutInvalid('A CSV file needs a layout.');
      if (profilesOf(access).some((profile) => profile.code === code)) {
        throw problem(409, 'payments.file_profile_code_taken', 'The code is taken.');
      }
      const profile: FakeFileProfile = {
        id: randomUUID(),
        organisationId: access.organisation.id,
        code,
        name: name.trim(),
        kind,
        format,
        layout,
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
        rowVersion: 0,
      };
      (access.state.fileProfiles ??= []).push(profile);
      audit(access, profile, 'create');
      return wire(profile);
    },
    201,
  );
}

async function retireProfile(context: RouteContext): Promise<void> {
  const id = profileId(context);
  const body = objectBody(await readBody(context.req), []);
  const access = writer(context);
  sendIdempotent(context, body, () => {
    const profile = findProfile(access, id);
    if (profile.status === 'RETIRED') {
      throw problem(409, 'payments.file_profile_retired', 'The file profile is retired.');
    }
    if (usedByAnAccount(access, id)) {
      throw problem(409, 'payments.file_profile_in_use', 'An account uses the file profile.');
    }
    Object.assign(profile, { status: 'RETIRED', rowVersion: profile.rowVersion + 1 });
    audit(access, profile, 'retire');
    return wire(profile);
  });
}

/** A closed, rejected or withdrawn account no longer uses its layouts. */
const usedByAnAccount = ({ state }: AccessContext, id: string) =>
  (state.settlementAccounts ?? []).some(
    (account) =>
      ['PENDING', 'APPROVED'].includes(account.status) &&
      [account.statementProfileId, account.payoutProfileId].includes(id),
  );

function audit(access: AccessContext, profile: FakeFileProfile, verb: string): void {
  recordAuditEvent(access.state, access, {
    entityType: 'FILE_PROFILE',
    entityId: profile.id,
    action: `file_profile.${verb}`,
    reason: null,
    severity: 'HIGH',
  });
}

export const paymentFileProfileRoutes: Route[] = [
  route('GET', PATH, listProfiles),
  route('POST', PATH, createProfile),
  route('GET', `${PATH}/:file_profile_id`, getProfile),
  route('POST', `${PATH}/:file_profile_id/retire`, retireProfile),
];
