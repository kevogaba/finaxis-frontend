import { randomUUID } from 'node:crypto';
import {
  requireAuthority,
  requireContext,
  requirePermission,
  requirePlatformContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { RunState } from '../state.mts';
import { FAKE_TODAY } from './market-holidays.mts';
import { isRealDate, UUID_PATTERN, wireDate } from './business-calendar.mts';

/**
 * The platform's regulatory packs and their versions, read only (platform #513, ADR 0060 W1, W2;
 * `docs/api/foundation-api.md`, "Regulatory Packs (Platform, #513)"). The seven acts on a version
 * (propose, amend, submit, withdraw, return, reject, approve) are here too, against the run's own
 * versions (`versionStore`).
 *
 * The order of checks mirrors the platform's controller and service:
 *
 * - A path id that is not a UUID, and an `against` that is not a UUID, is refused before the gate
 *   (Spring binds them before the `@PreAuthorize` runs): 400 `invalid_parameter`.
 * - The gate `@PreAuthorize("hasAuthority('regulatory_pack.view')")` names no code: 403 `forbidden`.
 * - The pack list: its filters are parsed (400), then the platform actor is built
 *   (`platform_context_required` for a tenant), then the service checks the page and size (400).
 * - The version list: the platform actor is built first (`platform_context_required`), then the
 *   status is parsed (400), then the page and size (400), then the pack (404).
 * - The other reads: the platform actor, then the pack (404), then the version, which must belong to
 *   that pack (404), then the `against` version (404).
 */

/** A regulatory pack as the platform's pack list states it (`RegulatoryPackResponse`). */
export interface FakeRegulatoryPack {
  id: string;
  packCode: string;
  marketCode: string;
  /** The regulator and the licence class the pack code names (V59's `regulator` and `licence_class`). */
  regulator: string;
  licenceClass: string;
  name: string;
  status: 'ACTIVE' | 'RETIRED';
}

export type FakeVersionStatus =
  'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'SUPERSEDED';

/** One parameter of a version: the catalogue key, its type, the stored JSON value and its citation. */
export interface FakePackParameter {
  key: string;
  valueType: string;
  value: unknown;
  citation: string;
}

/** A version of a pack (`RegulatoryPackVersionResponse`), with its parameters for the detail. */
export interface FakePackVersion {
  id: string;
  packId: string;
  versionNumber: number;
  status: FakeVersionStatus;
  statusReason: string | null;
  /** ISO dates (`yyyy-MM-dd`); the wire shape is `dd-MM-yyyy`. */
  effectiveFrom: string;
  effectiveTo: string | null;
  changeSummary: string;
  parameterRevision: number;
  contentDigest: string | null;
  proposedBy: string;
  submittedBy: string | null;
  submittedAt: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  parameters: FakePackParameter[];
}

/** The platform's pack status names (`RegulatoryPackStatus`); anything else is an `invalid_parameter`. */
const PACK_STATUSES = ['ACTIVE', 'RETIRED'];
/** The version status names (`RegulatoryPackVersionStatus`). */
const VERSION_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
  'SUPERSEDED',
];

const invalidParameter = (name: string) => problem(400, 'invalid_parameter', `Invalid ${name}.`);

/** The codes the `@PreAuthorize` gate accepts; its refusal names none of them. */
const VIEW_CODES = ['regulatory_pack.view'];

/** The pack's proposer and checkers. The first is the platform operator the scenario seeds. */
// The platform operator the scenarios seed (`IDS.jane` in scenarios.mts), who proposes every version.
const PROPOSER = '55555555-5555-4555-8555-555555555555';
const CHECKER = '18200000-0000-4000-8000-000000000002';
/**
 * The migration sentinels (ADR 0060 Q1, V64): the author and the approver of the seeded version 1 of
 * each pack. They are not users, so the UI labels them and never looks them up.
 */
const SEED_AUTHOR = '00000000-0000-0000-0511-000000000001';
const SEED_APPROVER = '00000000-0000-0000-0511-000000000002';
const SUBMITTED_AT = '2026-12-01T09:30:00+00:00';
const APPROVED_AT = '2026-12-02T14:05:00+00:00';
const DIGEST = 'a3f1c0de7b9e24d681f0a5c3b7e9d20f4c6a8b1e3d5f7092a4c6e8b0d2f4a6c8';

/** The parameter shapes the catalogue gives the fixtures' keys (`RegulatoryParameterCatalog`). */
const LANGUAGES = (value: string[]) => ({
  key: 'supported_languages',
  valueType: 'LANGUAGE_LIST',
  value,
  citation: 'ADR 0060 W7',
});
const DEFAULT_LANGUAGE = (value: string) => ({
  key: 'default_language',
  valueType: 'LANGUAGE',
  value,
  citation: 'ADR 0060 W7',
});
const CURRENCY = (value: string, citation: string) => ({
  key: 'market_currency',
  valueType: 'CURRENCY',
  value,
  citation,
});
const MONEY = (amount: string, currency: string, citation: string) => ({
  key: 'min_core_capital_amount',
  valueType: 'MONEY',
  value: { amount, currency },
  citation,
});
const PERCENT = (value: string, citation: string) => ({
  key: 'min_liquidity_ratio_pct',
  valueType: 'PERCENT',
  value,
  citation,
});
const WEEKEND = (citation: string) => ({
  key: 'weekend_days',
  valueType: 'ENUM',
  value: ['SATURDAY', 'SUNDAY'],
  citation,
});

const GN_675 = 'GN 675 of 2019, reg 46(1)';
const LN_82 = 'LN 82 of 2020, reg 11(1)(a)';

/**
 * The packs the platform seeds at V64 (names and codes from its migration), all ACTIVE. The platform's
 * ids are generated by the database; the fake fixes its own in the `18000000-` block.
 */
export const REGULATORY_PACKS: readonly FakeRegulatoryPack[] = [
  {
    id: '18000000-0000-4000-8000-000000000001',
    packCode: 'TZ-TCDC-TIER3A',
    marketCode: 'TZ',
    regulator: 'TCDC',
    licenceClass: 'TIER3A',
    name: 'Tanzania Tier 3 SACCOS, category A licence (GN 675 of 2019)',
    status: 'ACTIVE',
  },
  {
    id: '18000000-0000-4000-8000-000000000002',
    packCode: 'TZ-TCDC-TIER3B',
    marketCode: 'TZ',
    regulator: 'TCDC',
    licenceClass: 'TIER3B',
    name: 'Tanzania Tier 3 SACCOS, category B licence (GN 675 of 2019)',
    status: 'ACTIVE',
  },
  {
    id: '18000000-0000-4000-8000-000000000003',
    packCode: 'KE-SASRA-DT',
    marketCode: 'KE',
    regulator: 'SASRA',
    licenceClass: 'DT',
    name: 'Kenya deposit-taking Sacco societies (LN 95 of 2010)',
    status: 'ACTIVE',
  },
  {
    id: '18000000-0000-4000-8000-000000000004',
    packCode: 'KE-SASRA-NWDT',
    marketCode: 'KE',
    regulator: 'SASRA',
    licenceClass: 'NWDT',
    name: 'Kenya specified non-deposit-taking Sacco societies (LN 82 of 2020)',
    status: 'ACTIVE',
  },
];

const version = (
  id: string,
  packId: string,
  versionNumber: number,
  status: FakeVersionStatus,
  effectiveFrom: string,
  effectiveTo: string | null,
  parameters: FakePackParameter[],
  extra: Partial<FakePackVersion> = {},
): FakePackVersion => {
  // A withdrawn version was never submitted: it has no digest and no submission.
  const unsubmitted = status === 'DRAFT' || status === 'CANCELLED';
  const approved = status === 'APPROVED' || status === 'SUPERSEDED';
  // Version 1 is seeded by the migration, so its actors are the sentinels.
  const seeded = versionNumber === 1;
  return {
    id,
    packId,
    versionNumber,
    status,
    statusReason: null,
    effectiveFrom,
    effectiveTo,
    changeSummary: `Version ${versionNumber} of the pack`,
    parameterRevision: 1,
    contentDigest: unsubmitted ? null : DIGEST,
    proposedBy: seeded ? SEED_AUTHOR : PROPOSER,
    submittedBy: unsubmitted ? null : seeded ? SEED_AUTHOR : PROPOSER,
    submittedAt: unsubmitted ? null : SUBMITTED_AT,
    approvedBy: approved ? (seeded ? SEED_APPROVER : CHECKER) : null,
    approvedAt: approved ? APPROVED_AT : null,
    parameters,
    ...extra,
  };
};

/**
 * The versions the fixtures read: every status, with a predecessor to diff against and a first
 * version. The DRAFT of the first pack is its only open version, so the pack is not in preparation
 * twice. Parameters are fixed per version, keyed as the platform returns them (by key).
 */
export const REGULATORY_PACK_VERSIONS: readonly FakePackVersion[] = [
  // TZ-TCDC-TIER3A: an approved first version and a draft that would follow it.
  version(
    '18100000-0000-4000-8000-000000000101',
    '18000000-0000-4000-8000-000000000001',
    1,
    'APPROVED',
    '2026-01-01',
    null,
    [
      LANGUAGES(['en', 'sw']),
      DEFAULT_LANGUAGE('en'),
      MONEY('2000000', 'TZS', 'GN 675 of 2019, reg 11(1)(a)'),
      PERCENT('10', GN_675),
    ],
  ),
  version(
    '18100000-0000-4000-8000-000000000102',
    '18000000-0000-4000-8000-000000000001',
    2,
    'DRAFT',
    '2028-01-01',
    null,
    [
      LANGUAGES(['en', 'sw']),
      DEFAULT_LANGUAGE('en'),
      MONEY('2500000', 'TZS', 'GN 675 of 2019, reg 11(1)(a)'),
      PERCENT('10', GN_675),
    ],
  ),
  // TZ-TCDC-TIER3B: a superseded version, the approved one that replaced it (CHANGED, ADDED and
  // REMOVED keys), and a rejected proposal.
  version(
    '18100000-0000-4000-8000-000000000201',
    '18000000-0000-4000-8000-000000000002',
    1,
    'SUPERSEDED',
    '2026-01-01',
    '2026-12-31',
    [MONEY('1500000', 'TZS', 'GN 675 of 2019, reg 11(1)(b)'), PERCENT('8', GN_675)],
  ),
  version(
    '18100000-0000-4000-8000-000000000202',
    '18000000-0000-4000-8000-000000000002',
    2,
    'APPROVED',
    '2027-01-01',
    null,
    [
      LANGUAGES(['en', 'sw']),
      DEFAULT_LANGUAGE('en'),
      CURRENCY('TZS', 'GN 675 of 2019'),
      {
        key: 'market_timezone',
        valueType: 'TIMEZONE',
        value: 'Africa/Dar_es_Salaam',
        citation: 'GN 675 of 2019',
      },
      MONEY('1750000', 'TZS', 'GN 675 of 2019, reg 11(1)(b) (as amended)'),
      WEEKEND('ADR 0060 Q16'),
    ],
  ),
  version(
    '18100000-0000-4000-8000-000000000203',
    '18000000-0000-4000-8000-000000000002',
    3,
    'REJECTED',
    '2027-07-01',
    null,
    [MONEY('1750000', 'TZS', 'GN 675 of 2019, reg 11(1)(b) (as amended)')],
    { statusReason: 'The citation does not match the gazette notice.' },
  ),
  // KE-SASRA-DT: an approved first version, and a withdrawn proposal (CANCELLED).
  version(
    '18100000-0000-4000-8000-000000000301',
    '18000000-0000-4000-8000-000000000003',
    1,
    'APPROVED',
    '2026-01-01',
    null,
    [LANGUAGES(['en']), DEFAULT_LANGUAGE('en'), CURRENCY('KES', 'LN 95 of 2010, reg 3')],
  ),
  version(
    '18100000-0000-4000-8000-000000000302',
    '18000000-0000-4000-8000-000000000003',
    2,
    'CANCELLED',
    '2027-01-01',
    null,
    [LANGUAGES(['en']), DEFAULT_LANGUAGE('en'), CURRENCY('KES', 'LN 95 of 2010, reg 3')],
    { statusReason: 'Withdrawn while the citation was checked.' },
  ),
  // KE-SASRA-NWDT: a superseded first version, the approved one that replaced it, and a proposal
  // awaiting its checker.
  version(
    '18100000-0000-4000-8000-000000000401',
    '18000000-0000-4000-8000-000000000004',
    1,
    'SUPERSEDED',
    '2026-01-01',
    '2026-12-31',
    [DEFAULT_LANGUAGE('en'), CURRENCY('KES', LN_82), MONEY('5000000', 'KES', LN_82)],
  ),
  version(
    '18100000-0000-4000-8000-000000000402',
    '18000000-0000-4000-8000-000000000004',
    2,
    'APPROVED',
    '2027-01-01',
    null,
    [
      DEFAULT_LANGUAGE('en'),
      CURRENCY('KES', LN_82),
      MONEY('6000000', 'KES', LN_82),
      WEEKEND('ADR 0060 Q16'),
    ],
  ),
  version(
    '18100000-0000-4000-8000-000000000403',
    '18000000-0000-4000-8000-000000000004',
    3,
    'PENDING_APPROVAL',
    '2027-07-01',
    null,
    [
      DEFAULT_LANGUAGE('en'),
      CURRENCY('KES', LN_82),
      MONEY('6000000', 'KES', LN_82),
      WEEKEND('ADR 0060 Q16'),
      PERCENT('12', LN_82),
    ],
  ),
];

/** A version's wire shape in the list (no parameters). */
function wireVersion(item: FakePackVersion) {
  return {
    id: item.id,
    pack_id: item.packId,
    version_number: item.versionNumber,
    status: item.status,
    status_reason: item.statusReason,
    effective_from: wireDate(item.effectiveFrom),
    effective_to: item.effectiveTo === null ? null : wireDate(item.effectiveTo),
    change_summary: item.changeSummary,
    parameter_revision: item.parameterRevision,
    content_digest: item.contentDigest,
    proposed_by: item.proposedBy,
    submitted_by: item.submittedBy,
    submitted_at: item.submittedAt,
    approved_by: item.approvedBy,
    approved_at: item.approvedAt,
  };
}

/** The wire shape of the pack (`RegulatoryPackResponse`). */
function wirePack(pack: FakeRegulatoryPack) {
  return {
    id: pack.id,
    pack_code: pack.packCode,
    market_code: pack.marketCode,
    regulator: pack.regulator,
    licence_class: pack.licenceClass,
    name: pack.name,
    status: pack.status,
  };
}

/** A parameter's wire shape, the value as stored (a string stays a string). */
function wireParameter(parameter: FakePackParameter) {
  return {
    parameter_key: parameter.key,
    value_type: parameter.valueType,
    value: parameter.value,
    source_citation: parameter.citation,
  };
}

/** The version's detail (`RegulatoryPackVersionDetailResponse`): its facts and its parameters by key. */
function wireDetail(item: FakePackVersion) {
  return {
    ...wireVersion(item),
    parameters: [...item.parameters]
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
      .map(wireParameter),
  };
}

/**
 * The run's versions: the fixtures, copied on first use so a write changes only its own run. A
 * scenario that needs other versions sets `regulatoryPackVersions` itself.
 */
function versionStore(state: RunState): FakePackVersion[] {
  if (state.regulatoryPackVersions === undefined) {
    state.regulatoryPackVersions = REGULATORY_PACK_VERSIONS.map((item) => structuredClone(item));
    const author = state.regulatoryPackPendingAuthor;
    if (author !== undefined) {
      for (const item of state.regulatoryPackVersions) {
        if (item.id === PENDING_VERSION_ID) {
          item.proposedBy = author;
          item.submittedBy = author;
        }
      }
    }
  }
  return state.regulatoryPackVersions;
}

const versionsOf = (state: RunState, packId: string) =>
  versionStore(state).filter((item) => item.packId === packId);

/** Newest version number first: the platform's order for a pack's versions. */
const newestFirst = (a: FakePackVersion, b: FakePackVersion) => b.versionNumber - a.versionNumber;

function findPack(packId: string): FakeRegulatoryPack {
  const pack = REGULATORY_PACKS.find((candidate) => candidate.id === packId);
  if (pack === undefined)
    throw problem(404, 'regulatory.pack_not_found', 'No regulatory pack has this id.');
  return pack;
}

function findVersion(state: RunState, packId: string, versionId: string): FakePackVersion {
  const item = versionStore(state).find(
    (candidate) => candidate.id === versionId && candidate.packId === packId,
  );
  if (item === undefined) {
    throw problem(404, 'regulatory.pack_version_not_found', 'No version of this pack has this id.');
  }
  return item;
}

/** The predecessor: the APPROVED or SUPERSEDED version with the latest start strictly before this one's. */
function predecessorOf(state: RunState, item: FakePackVersion): FakePackVersion | null {
  const earlier = versionsOf(state, item.packId)
    .filter(
      (candidate) =>
        (candidate.status === 'APPROVED' || candidate.status === 'SUPERSEDED') &&
        candidate.effectiveFrom < item.effectiveFrom,
    )
    .sort((a, b) =>
      a.effectiveFrom < b.effectiveFrom ? 1 : a.effectiveFrom > b.effectiveFrom ? -1 : 0,
    );
  return earlier[0] ?? null;
}

/**
 * The keys that differ between two versions, sorted by key: a key is ADDED, REMOVED or CHANGED when
 * its value type, its canonical value or its citation differs. A missing baseline makes every key
 * ADDED, and `against` equal to the version is no difference.
 */
function differencesOf(after: FakePackVersion, before: FakePackVersion | null) {
  const keys = new Set([
    ...(before?.parameters ?? []).map((parameter) => parameter.key),
    ...after.parameters.map((parameter) => parameter.key),
  ]);
  const side = (parameter: FakePackParameter | undefined) =>
    parameter === undefined
      ? null
      : {
          value_type: parameter.valueType,
          value: parameter.value,
          source_citation: parameter.citation,
        };
  return [...keys]
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .flatMap((key) => {
      const was = before?.parameters.find((parameter) => parameter.key === key);
      const now = after.parameters.find((parameter) => parameter.key === key);
      if (was !== undefined && now !== undefined) {
        const changed =
          was.valueType !== now.valueType ||
          JSON.stringify(was.value) !== JSON.stringify(now.value) ||
          was.citation !== now.citation;
        return changed
          ? [{ parameter_key: key, kind: 'CHANGED', before: side(was), after: side(now) }]
          : [];
      }
      if (now !== undefined)
        return [{ parameter_key: key, kind: 'ADDED', before: null, after: side(now) }];
      return [{ parameter_key: key, kind: 'REMOVED', before: side(was), after: null }];
    });
}

/**
 * The service's page check (`requireValidPage`): a page of zero or more and a size of 1 to 100, each a
 * whole number, else 400 `invalid_parameter`.
 */
function requirePaging(query: URLSearchParams): void {
  const page = query.get('page');
  const size = query.get('size');
  if (page !== null && !/^\d+$/.test(page)) throw invalidParameter('page');
  if (size !== null && !(/^\d+$/.test(size) && Number(size) >= 1 && Number(size) <= 100))
    throw invalidParameter('size');
}

/** A path id that is not a UUID is refused before the gate. */
function idOf(context: RouteContext, name: string): string {
  const id = context.params[name] ?? '';
  if (!UUID_PATTERN.test(id)) throw problem(400, 'invalid_parameter', `Invalid ${name}.`);
  return id;
}

/** The platform's pack list, `GET /api/v1/platform/regulatory-packs`: a platform caller with the view. */
function listPacks(context: RouteContext): void {
  const access = requireContext(context);
  requireAuthority(access, VIEW_CODES);
  const { query } = context;
  const market = query.get('market_code');
  const status = query.get('status');
  // RegulatoryQueryParameters: a market is two capital letters, a status one of the enum's names.
  if (market !== null && market !== '' && !/^[A-Z]{2}$/.test(market))
    throw invalidParameter('market_code');
  if (status !== null && status !== '' && !PACK_STATUSES.includes(status))
    throw invalidParameter('status');
  requirePlatformContext(access);
  requirePaging(query);
  // The list is by pack code (the platform's order), filtered after the sort.
  const packs = [...REGULATORY_PACKS]
    .sort((a, b) => (a.packCode < b.packCode ? -1 : a.packCode > b.packCode ? 1 : 0))
    .filter(
      (pack) => (!market || pack.marketCode === market) && (!status || pack.status === status),
    );
  sendJson(context.res, 200, pageOf(packs.map(wirePack), query));
}

function getPack(context: RouteContext): void {
  const packId = idOf(context, 'pack_id');
  const access = requireContext(context);
  requireAuthority(access, VIEW_CODES);
  requirePlatformContext(access);
  sendJson(context.res, 200, wirePack(findPack(packId)));
}

function listVersions(context: RouteContext): void {
  const packId = idOf(context, 'pack_id');
  const access = requireContext(context);
  requireAuthority(access, VIEW_CODES);
  // The platform actor is built before the status is read, so a tenant caller gets the context refusal.
  requirePlatformContext(access);
  const { query } = context;
  const status = query.get('status');
  if (status !== null && status !== '' && !VERSION_STATUSES.includes(status))
    throw invalidParameter('status');
  requirePaging(query);
  findPack(packId);
  const versions = versionsOf(context.state, packId)
    .filter((item) => !status || item.status === status)
    .sort(newestFirst);
  sendJson(context.res, 200, pageOf(versions.map(wireVersion), query));
}

function getVersion(context: RouteContext): void {
  const packId = idOf(context, 'pack_id');
  const versionId = idOf(context, 'version_id');
  const access = requireContext(context);
  requireAuthority(access, VIEW_CODES);
  requirePlatformContext(access);
  findPack(packId);
  sendJson(context.res, 200, wireDetail(findVersion(context.state, packId, versionId)));
}

function diffVersion(context: RouteContext): void {
  const packId = idOf(context, 'pack_id');
  const versionId = idOf(context, 'version_id');
  const against = context.query.get('against');
  if (against !== null && !UUID_PATTERN.test(against)) throw invalidParameter('against');
  const access = requireContext(context);
  requireAuthority(access, VIEW_CODES);
  requirePlatformContext(access);
  findPack(packId);
  const item = findVersion(context.state, packId, versionId);
  let baseline: FakePackVersion | null;
  if (against === null) {
    baseline = predecessorOf(context.state, item);
  } else {
    if (against === versionId) {
      sendJson(context.res, 200, {
        version_id: versionId,
        against_version_id: against,
        differences: [],
      });
      return;
    }
    baseline = findVersion(context.state, packId, against);
  }
  sendJson(context.res, 200, {
    version_id: versionId,
    against_version_id: baseline?.id ?? null,
    differences: differencesOf(item, baseline),
  });
}

/** The catalogue's keys and the type each takes, as the fixtures write them (the platform's catalogue). */
const CATALOGUE: ReadonlyMap<string, string> = new Map([
  ...REGULATORY_PACK_VERSIONS.flatMap((item) =>
    item.parameters.map((parameter) => [parameter.key, parameter.valueType] as const),
  ),
  // No fixture version holds it, but the platform's catalogue does (a TIMEZONE every class requires).
  ['market_timezone', 'TIMEZONE'] as const,
]);

/** KE-SASRA-NWDT v3, the pending version the checker decides (V64's fixture). */
const PENDING_VERSION_ID = '18100000-0000-4000-8000-000000000403';
const PROPOSE_CODE = 'regulatory_pack.propose';
const APPROVE_CODE = 'regulatory_pack.approve';
/** The digest a submission records; the fixtures' content is the one the fake approves. */
const SUBMITTED_DIGEST = DIGEST;
const MAX_PARAMETERS = 100;
const MAX_REASON = 500;
/** The fixed instant the fake stamps on a write, so a run's rows are the same on every replay. */
const FAKE_INSTANT = `${FAKE_TODAY}T09:00:00.000Z`;
const MAX_SUMMARY = 2000;
const WIRE_DATE_PATTERN = /^(\d{2})-(\d{2})-(\d{4})$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A `dd-MM-yyyy` date read as ISO, refused (400) when it is not a real day. */
function dateOf(wire: string): string {
  const match = WIRE_DATE_PATTERN.exec(wire);
  if (match === null || !isRealDate(Number(match[3]), Number(match[2]), Number(match[1]))) {
    throw problem(400, 'validation_failed', 'effective_from must be a real dd-MM-yyyy date.');
  }
  return `${match[3]}-${match[2]}-${match[1]}`;
}

/** The body's parameters, shape-checked (400) before the service's catalogue checks (422). */
function wireParametersOf(value: unknown): FakePackParameter[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_PARAMETERS) {
    throw problem(400, 'validation_failed', 'parameters must hold 1 to 100 entries.');
  }
  return value.map((entry) => {
    if (
      !isRecord(entry) ||
      typeof entry.parameter_key !== 'string' ||
      entry.parameter_key.trim() === '' ||
      typeof entry.value_type !== 'string' ||
      entry.value === undefined ||
      typeof entry.source_citation !== 'string' ||
      entry.source_citation.trim() === ''
    ) {
      throw problem(400, 'validation_failed', 'A parameter is missing a field.');
    }
    return {
      key: entry.parameter_key,
      valueType: entry.value_type,
      value: entry.value,
      citation: entry.source_citation,
    };
  });
}

/** Whether a stored value fits its type, approximating the platform's value rules. */
function valueFits(valueType: string, value: unknown): boolean {
  switch (valueType) {
    case 'BOOLEAN':
      return typeof value === 'boolean';
    case 'INTEGER':
      return typeof value === 'number' && Number.isInteger(value);
    case 'DECIMAL':
    case 'PERCENT':
      return typeof value === 'string' && /^-?\d{1,20}(\.\d+)?$/.test(value);
    case 'MONEY':
      return (
        isRecord(value) &&
        Object.keys(value).length === 2 &&
        typeof value.amount === 'string' &&
        /^\d+(\.\d+)?$/.test(value.amount) &&
        typeof value.currency === 'string' &&
        /^[A-Z]{3}$/.test(value.currency)
      );
    case 'MONTH_DAY':
      return typeof value === 'string' && /^\d{2}-\d{2}$/.test(value);
    case 'LANGUAGE':
      return typeof value === 'string' && /^[a-z]{2}$/.test(value);
    case 'LANGUAGE_LIST':
      return (
        Array.isArray(value) &&
        value.length > 0 &&
        value.every((code) => typeof code === 'string' && /^[a-z]{2}$/.test(code))
      );
    case 'CURRENCY':
      return typeof value === 'string' && /^[A-Z]{3}$/.test(value);
    case 'TIMEZONE':
      return typeof value === 'string' && value !== '';
    case 'ENUM':
      return (
        typeof value === 'string' ||
        (Array.isArray(value) && value.every((member) => typeof member === 'string'))
      );
    default:
      return false;
  }
}

/** The keys every licence class must carry (the platform's `EVERY_CLASS` entries). */
const REQUIRED_KEYS: readonly string[] = [
  'supported_languages',
  'default_language',
  'market_currency',
  'market_timezone',
];

/**
 * The service's catalogue check, parameter by parameter: an unknown key, a type the catalogue does not
 * give that key, then a value that does not fit its type; then every required key must be present.
 */
function checkedParameters(parameters: readonly FakePackParameter[]): FakePackParameter[] {
  parameters.forEach((parameter) => {
    const expected = CATALOGUE.get(parameter.key);
    if (expected === undefined) {
      throw problem(
        422,
        'regulatory.parameter_key_unknown',
        'A parameter key is not in the catalogue.',
      );
    }
    if (expected !== parameter.valueType) {
      throw problem(
        422,
        'regulatory.parameter_value_type_mismatch',
        'A parameter is stored with a type other than the catalogue gives its key.',
      );
    }
    if (!valueFits(expected, parameter.value)) {
      throw problem(
        422,
        'regulatory.parameter_value_invalid',
        'A parameter value is malformed for its type.',
      );
    }
  });
  const present = new Set(parameters.map((parameter) => parameter.key));
  if (REQUIRED_KEYS.some((key) => !present.has(key))) {
    throw problem(
      422,
      'regulatory.parameter_required_missing',
      'A parameter every licence class requires is missing.',
    );
  }
  return [...parameters];
}

/** A reason of 1 to 500 code points that is not only whitespace (422 otherwise). */
function reasonOf(raw: unknown): string {
  const reason = isRecord(raw) ? raw.reason : undefined;
  if (typeof reason !== 'string' || reason.trim() === '') {
    throw problem(422, 'regulatory.pack_version_reason_required', 'A reason is required.');
  }
  if (Array.from(reason).length > MAX_REASON) {
    throw problem(422, 'regulatory.pack_version_reason_too_long', 'The reason is too long.');
  }
  return reason;
}

/** The request body of a write that takes an optional body; a missing body is `{}`. */
function bodyOf(raw: unknown, keys: readonly string[]): Record<string, unknown> {
  return raw === null || raw === undefined ? {} : objectBody(raw, keys);
}

/** The gate of a write: the caller's context, the named permission, then the platform context. */
function writeAccess(context: RouteContext, code: string): AccessContext {
  const access = requireContext(context);
  requirePermission(access, code);
  requirePlatformContext(access);
  return access;
}

/** The pack, which the writes check after their own version lookups where the platform does. */
function activePack(packId: string): FakeRegulatoryPack {
  const pack = findPack(packId);
  if (pack.status !== 'ACTIVE') {
    throw problem(409, 'regulatory.pack_retired', 'The regulatory pack is retired.');
  }
  return pack;
}

/** A version the act is legal on: its id (404, of this pack) and its status (409). */
function versionIn(state: RunState, packId: string, versionId: string, status: FakeVersionStatus) {
  const item = findVersion(state, packId, versionId);
  if (item.status !== status) {
    throw problem(
      409,
      'regulatory.pack_version_transition_not_allowed',
      'The act does not apply to this status.',
    );
  }
  return item;
}

/** A checker is never the author or the submitter of the version (403). */
function requireChecker(access: AccessContext, item: FakePackVersion): void {
  if (item.proposedBy === access.claims.userId) {
    throw problem(
      403,
      'regulatory.pack_version_checker_is_author',
      'The author cannot decide this version.',
    );
  }
  if (item.submittedBy === access.claims.userId) {
    throw problem(
      403,
      'regulatory.pack_version_checker_is_submitter',
      'The submitter cannot decide this version.',
    );
  }
}

/** Only the author may amend, submit or withdraw (403). */
function requireAuthor(access: AccessContext, item: FakePackVersion): void {
  if (item.proposedBy !== access.claims.userId) {
    throw problem(
      403,
      'regulatory.pack_version_not_author',
      'Only the author can change this version.',
    );
  }
}

/** The start must fall after today (the fake pins today; see market-holidays.mts). */
function requireFuture(iso: string): void {
  if (iso <= FAKE_TODAY) {
    throw problem(
      422,
      'regulatory.pack_version_effective_from_not_future',
      'The start must be after today.',
    );
  }
}

/** The latest APPROVED version of the pack, the one an approval supersedes. */
function approvedOf(state: RunState, packId: string): FakePackVersion | undefined {
  return versionsOf(state, packId)
    .filter((item) => item.status === 'APPROVED')
    .sort((a, b) =>
      a.effectiveFrom < b.effectiveFrom ? 1 : a.effectiveFrom > b.effectiveFrom ? -1 : 0,
    )[0];
}

function requireAfterApproved(state: RunState, packId: string, iso: string): void {
  const predecessor = approvedOf(state, packId);
  if (predecessor !== undefined && predecessor.effectiveFrom >= iso) {
    throw problem(
      422,
      'regulatory.pack_version_starts_before_predecessor',
      'The start must follow the version it replaces.',
    );
  }
}

/** The day before an ISO date. */
function dayBefore(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/** `POST .../versions`: the service's order is the pack, no open version, the catalogue, the dates. */
async function proposeVersion(context: RouteContext): Promise<void> {
  const packId = idOf(context, 'pack_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['effective_from', 'change_summary', 'parameters']);
  const effectiveFromWire = stringField(body, 'effective_from', { required: true }) ?? '';
  const summary = stringField(body, 'change_summary', { required: true }) ?? '';
  if (summary.trim() === '' || summary.length > MAX_SUMMARY) {
    throw problem(400, 'validation_failed', 'change_summary must be 1 to 2000 characters.');
  }
  const parameters = wireParametersOf(body.parameters);
  const effectiveFrom = dateOf(effectiveFromWire);
  const access = writeAccess(context, PROPOSE_CODE);
  sendIdempotentWith(context, raw, () => {
    activePack(packId);
    if (
      versionsOf(context.state, packId).some(
        (item) => item.status === 'DRAFT' || item.status === 'PENDING_APPROVAL',
      )
    ) {
      throw problem(
        409,
        'regulatory.pack_version_in_preparation',
        'A version of this pack is still in preparation.',
      );
    }
    const checked = checkedParameters(parameters);
    requireFuture(effectiveFrom);
    requireAfterApproved(context.state, packId, effectiveFrom);
    const number =
      Math.max(0, ...versionsOf(context.state, packId).map((item) => item.versionNumber)) + 1;
    const item: FakePackVersion = {
      id: randomUUID(),
      packId,
      versionNumber: number,
      status: 'DRAFT',
      statusReason: null,
      effectiveFrom,
      effectiveTo: null,
      changeSummary: summary,
      parameterRevision: 1,
      contentDigest: null,
      proposedBy: access.claims.userId,
      submittedBy: null,
      submittedAt: null,
      approvedBy: null,
      approvedAt: null,
      parameters: checked,
    };
    versionStore(context.state).push(item);
    return { status: 201, body: wireVersion(item) };
  });
}

/** `PATCH .../versions/{id}`: a draft's parameters, as its author; an unchanged set answers unchanged. */
async function amendVersion(context: RouteContext): Promise<void> {
  const packId = idOf(context, 'pack_id');
  const versionId = idOf(context, 'version_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['parameters']);
  const parameters = wireParametersOf(body.parameters);
  const access = writeAccess(context, PROPOSE_CODE);
  sendIdempotentWith(context, raw, () => {
    const current = versionIn(context.state, packId, versionId, 'DRAFT');
    requireAuthor(access, current);
    activePack(packId);
    const checked = checkedParameters(parameters);
    const sameSet = JSON.stringify(current.parameters) === JSON.stringify(checked);
    if (!sameSet) {
      current.parameterRevision += 1;
      current.parameters = checked;
    }
    return { status: 200, body: wireVersion(current) };
  });
}

/** `POST .../submit`: a draft goes to a checker, with its content digest. */
async function submitVersion(context: RouteContext): Promise<void> {
  const packId = idOf(context, 'pack_id');
  const versionId = idOf(context, 'version_id');
  const raw = await readBody(context.req);
  const access = writeAccess(context, PROPOSE_CODE);
  sendIdempotentWith(context, raw ?? {}, () => {
    const current = versionIn(context.state, packId, versionId, 'DRAFT');
    requireAuthor(access, current);
    activePack(packId);
    requireFuture(current.effectiveFrom);
    current.status = 'PENDING_APPROVAL';
    current.contentDigest = SUBMITTED_DIGEST;
    current.submittedBy = access.claims.userId;
    current.submittedAt = FAKE_INSTANT;
    return { status: 200, body: wireVersion(current) };
  });
}

/** `POST .../withdraw`: a draft is cancelled by its author, with a reason. Allowed on a retired pack. */
async function withdrawVersion(context: RouteContext): Promise<void> {
  const packId = idOf(context, 'pack_id');
  const versionId = idOf(context, 'version_id');
  const raw = await readBody(context.req);
  const body = bodyOf(raw, ['reason']);
  const access = writeAccess(context, PROPOSE_CODE);
  sendIdempotentWith(context, raw ?? {}, () => {
    const reason = reasonOf(body);
    const current = versionIn(context.state, packId, versionId, 'DRAFT');
    requireAuthor(access, current);
    current.status = 'CANCELLED';
    current.statusReason = reason;
    return { status: 200, body: wireVersion(current) };
  });
}

/** `POST .../return`: a checker sends a submitted version back to its author, with a reason. */
async function returnVersion(context: RouteContext): Promise<void> {
  const packId = idOf(context, 'pack_id');
  const versionId = idOf(context, 'version_id');
  const raw = await readBody(context.req);
  const body = bodyOf(raw, ['reason']);
  const access = writeAccess(context, APPROVE_CODE);
  sendIdempotentWith(context, raw ?? {}, () => {
    const current = versionIn(context.state, packId, versionId, 'PENDING_APPROVAL');
    requireChecker(access, current);
    findPack(packId);
    current.statusReason = reasonOf(body);
    current.status = 'DRAFT';
    current.contentDigest = null;
    current.submittedBy = null;
    current.submittedAt = null;
    return { status: 200, body: wireVersion(current) };
  });
}

/** `POST .../reject`: a checker rejects a submitted version, with a reason. Terminal. */
async function rejectVersion(context: RouteContext): Promise<void> {
  const packId = idOf(context, 'pack_id');
  const versionId = idOf(context, 'version_id');
  const raw = await readBody(context.req);
  const body = bodyOf(raw, ['reason']);
  const access = writeAccess(context, APPROVE_CODE);
  sendIdempotentWith(context, raw ?? {}, () => {
    const current = versionIn(context.state, packId, versionId, 'PENDING_APPROVAL');
    requireChecker(access, current);
    findPack(packId);
    current.statusReason = reasonOf(body);
    current.status = 'REJECTED';
    return { status: 200, body: wireVersion(current) };
  });
}

/**
 * `POST .../approve`: the checker approves; the version it replaces is superseded the day before. The
 * order is the service's: the version, the checker, the pack (409 retired), the digest, the start
 * (after today), then the predecessor's start.
 */
async function approveVersion(context: RouteContext): Promise<void> {
  const packId = idOf(context, 'pack_id');
  const versionId = idOf(context, 'version_id');
  const raw = await readBody(context.req);
  const access = writeAccess(context, APPROVE_CODE);
  sendIdempotentWith(context, raw ?? {}, () => {
    const current = versionIn(context.state, packId, versionId, 'PENDING_APPROVAL');
    requireChecker(access, current);
    activePack(packId);
    requireFuture(current.effectiveFrom);
    requireAfterApproved(context.state, packId, current.effectiveFrom);
    const predecessor = approvedOf(context.state, packId);
    if (predecessor !== undefined) {
      predecessor.status = 'SUPERSEDED';
      predecessor.effectiveTo = dayBefore(current.effectiveFrom);
    }
    current.status = 'APPROVED';
    current.approvedBy = access.claims.userId;
    current.approvedAt = FAKE_INSTANT;
    return { status: 200, body: wireVersion(current) };
  });
}

/** The platform's pack reads, `GET /api/v1/platform/regulatory-packs...`: a platform caller with the view. */
export const regulatoryPackRoutes: Route[] = [
  route('GET', '/api/v1/platform/regulatory-packs', listPacks),
  route('GET', '/api/v1/platform/regulatory-packs/:pack_id', getPack),
  route('GET', '/api/v1/platform/regulatory-packs/:pack_id/versions', listVersions),
  route('GET', '/api/v1/platform/regulatory-packs/:pack_id/versions/:version_id', getVersion),
  route('GET', '/api/v1/platform/regulatory-packs/:pack_id/versions/:version_id/diff', diffVersion),
  route('POST', '/api/v1/platform/regulatory-packs/:pack_id/versions', proposeVersion),
  route('PATCH', '/api/v1/platform/regulatory-packs/:pack_id/versions/:version_id', amendVersion),
  route(
    'POST',
    '/api/v1/platform/regulatory-packs/:pack_id/versions/:version_id/submit',
    submitVersion,
  ),
  route(
    'POST',
    '/api/v1/platform/regulatory-packs/:pack_id/versions/:version_id/withdraw',
    withdrawVersion,
  ),
  route(
    'POST',
    '/api/v1/platform/regulatory-packs/:pack_id/versions/:version_id/return',
    returnVersion,
  ),
  route(
    'POST',
    '/api/v1/platform/regulatory-packs/:pack_id/versions/:version_id/reject',
    rejectVersion,
  ),
  route(
    'POST',
    '/api/v1/platform/regulatory-packs/:pack_id/versions/:version_id/approve',
    approveVersion,
  ),
];
