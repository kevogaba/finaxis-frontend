import { requireAuthority, requireContext, requirePlatformContext } from '../access.mts';
import { pageOf, problem, sendJson } from '../http.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import { UUID_PATTERN, wireDate } from './business-calendar.mts';

/**
 * The platform's regulatory packs and their versions, read only (platform #513, ADR 0060 W1, W2;
 * `docs/api/foundation-api.md`, "Regulatory Packs (Platform, #513)"). The writes come with the
 * lifecycle; the fake answers only the reads here.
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
    [MONEY('1750000', 'TZS', 'GN 675 of 2019, reg 11(1)(b) (as amended)'), WEEKEND('ADR 0060 Q16')],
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

const versionsOf = (packId: string) =>
  REGULATORY_PACK_VERSIONS.filter((item) => item.packId === packId);

/** Newest version number first: the platform's order for a pack's versions. */
const newestFirst = (a: FakePackVersion, b: FakePackVersion) => b.versionNumber - a.versionNumber;

function findPack(packId: string): FakeRegulatoryPack {
  const pack = REGULATORY_PACKS.find((candidate) => candidate.id === packId);
  if (pack === undefined)
    throw problem(404, 'regulatory.pack_not_found', 'No regulatory pack has this id.');
  return pack;
}

function findVersion(packId: string, versionId: string): FakePackVersion {
  const item = REGULATORY_PACK_VERSIONS.find(
    (candidate) => candidate.id === versionId && candidate.packId === packId,
  );
  if (item === undefined) {
    throw problem(404, 'regulatory.pack_version_not_found', 'No version of this pack has this id.');
  }
  return item;
}

/** The predecessor: the APPROVED or SUPERSEDED version with the latest start strictly before this one's. */
function predecessorOf(item: FakePackVersion): FakePackVersion | null {
  const earlier = versionsOf(item.packId)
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
  const versions = versionsOf(packId)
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
  sendJson(context.res, 200, wireDetail(findVersion(packId, versionId)));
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
  const item = findVersion(packId, versionId);
  let baseline: FakePackVersion | null;
  if (against === null) {
    baseline = predecessorOf(item);
  } else {
    if (against === versionId) {
      sendJson(context.res, 200, {
        version_id: versionId,
        against_version_id: against,
        differences: [],
      });
      return;
    }
    baseline = findVersion(packId, against);
  }
  sendJson(context.res, 200, {
    version_id: versionId,
    against_version_id: baseline?.id ?? null,
    differences: differencesOf(item, baseline),
  });
}

/** The platform's pack reads, `GET /api/v1/platform/regulatory-packs...`: a platform caller with the view. */
export const regulatoryPackRoutes: Route[] = [
  route('GET', '/api/v1/platform/regulatory-packs', listPacks),
  route('GET', '/api/v1/platform/regulatory-packs/:pack_id', getPack),
  route('GET', '/api/v1/platform/regulatory-packs/:pack_id/versions', listVersions),
  route('GET', '/api/v1/platform/regulatory-packs/:pack_id/versions/:version_id', getVersion),
  route('GET', '/api/v1/platform/regulatory-packs/:pack_id/versions/:version_id/diff', diffVersion),
];
