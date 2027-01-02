import {
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { problem, sendJson } from '../http.mts';
import { route } from '../router.mts';
import type { Route } from '../router.mts';
import type { RunState } from '../state.mts';
import { REGULATORY_PACKS } from './regulatory-packs.mts';
import type { FakeRegulatoryPack } from './regulatory-packs.mts';

/**
 * `GET /api/v1/tenant/regulatory-profile` (platform ADR 0060 W2, W3, W7; `docs/api/foundation-api.md`,
 * "The tenant's regulatory profile"). Mirrors the platform's answers, status codes and refusals.
 *
 * The fake stores the parameters of one pack only: KE-SASRA-NWDT, version 1 as V64 seeded it and
 * version 2 as V66 supersedes it (weekend days from 2027-01-01). A tenant bound to any other pack
 * is answered `409 regulatory.pack_version_missing`, because the fake holds no version of it.
 */

interface FakeProfileParameter {
  parameter_key: string;
  value_type: string;
  value: unknown;
  source_citation: string;
}

interface FakeProfileVersion {
  id: string;
  versionNumber: number;
  /** ISO dates, so the in-force window compares as text. */
  effectiveFrom: string;
  effectiveTo: string | null;
  parameters: FakeProfileParameter[];
}

/** V64's ten parameters of KE-SASRA-NWDT, version 1 (values and citations as the migration seeds them). */
const NWDT_V1_PARAMETERS: FakeProfileParameter[] = [
  {
    parameter_key: 'supported_languages',
    value_type: 'LANGUAGE_LIST',
    value: ['en'],
    source_citation: 'ADR 0060 W7',
  },
  {
    parameter_key: 'default_language',
    value_type: 'LANGUAGE',
    value: 'en',
    source_citation: 'ADR 0060 W7',
  },
  {
    parameter_key: 'market_currency',
    value_type: 'CURRENCY',
    value: 'KES',
    source_citation: 'ISO 4217',
  },
  {
    parameter_key: 'market_timezone',
    value_type: 'TIMEZONE',
    value: 'Africa/Nairobi',
    source_citation: 'IANA Time Zone Database',
  },
  {
    parameter_key: 'min_core_capital_amount',
    value_type: 'MONEY',
    value: { amount: '5000000', currency: 'KES' },
    source_citation: 'LN 82 of 2020, reg 11(1)(a)',
  },
  {
    parameter_key: 'min_core_capital_to_total_assets_pct',
    value_type: 'PERCENT',
    value: '8',
    source_citation: 'LN 82 of 2020, reg 11(1)(b)',
  },
  {
    parameter_key: 'min_core_capital_to_deposits_pct',
    value_type: 'PERCENT',
    value: '5',
    source_citation: 'LN 82 of 2020, reg 11(1)(c)',
  },
  {
    parameter_key: 'min_retained_and_reserves_share_of_core_capital_pct',
    value_type: 'PERCENT',
    value: '50',
    source_citation: 'LN 82 of 2020, reg 11(1)(b) proviso',
  },
  {
    parameter_key: 'min_liquidity_ratio_pct',
    value_type: 'PERCENT',
    value: '10',
    source_citation: 'LN 82 of 2020, reg 14(3)',
  },
  {
    parameter_key: 'max_external_borrowing_to_total_assets_pct',
    value_type: 'PERCENT',
    value: '25',
    source_citation: 'LN 82 of 2020, reg 35(1)',
  },
];

/** V66: version 1's parameters unchanged, plus weekend_days (an owner policy choice, ADR 0060 Q16). */
const NWDT_V2_PARAMETERS: FakeProfileParameter[] = [
  ...NWDT_V1_PARAMETERS,
  {
    parameter_key: 'weekend_days',
    value_type: 'ENUM',
    value: ['SATURDAY', 'SUNDAY'],
    source_citation: 'ADR 0060 Q16',
  },
];

const VERSIONS_BY_PACK: Readonly<Record<string, readonly FakeProfileVersion[]>> = {
  'KE-SASRA-NWDT': [
    {
      id: '18000000-0000-4000-8000-000000000101',
      versionNumber: 1,
      effectiveFrom: '2026-01-01',
      effectiveTo: '2026-12-31',
      parameters: NWDT_V1_PARAMETERS,
    },
    {
      id: '18000000-0000-4000-8000-000000000201',
      versionNumber: 2,
      effectiveFrom: '2027-01-01',
      effectiveTo: null,
      parameters: NWDT_V2_PARAMETERS,
    },
  ],
};

/** `dd-MM-yyyy` to ISO, for comparing a business date with a version's window. */
function isoOf(businessDate: string): string {
  const [day = '', month = '', year = ''] = businessDate.split('-');
  return `${year}-${month}-${day}`;
}

/** ISO to the platform's `dd-MM-yyyy`. */
function businessDateOf(iso: string): string {
  const [year = '', month = '', day = ''] = iso.split('-');
  return `${day}-${month}-${year}`;
}

// The platform's refusals (RegulatoryPolicyErrors): fixed text, naming no value, citation or code.
const bindingMissing = () =>
  problem(
    409,
    'regulatory.binding_missing',
    'The organisation has no regulatory pack binding in force on the business date.',
  );
const packVersionMissing = () =>
  problem(
    409,
    'regulatory.pack_version_missing',
    'The regulatory pack has no approved version in force on the date.',
  );

function profileFor(state: RunState, access: AccessContext) {
  // No business date means no binding in force on it (the platform's answer, not a 404).
  const record = state.businessDates.find(
    (candidate) => candidate.organisationId === access.organisation.id,
  );
  if (!record) throw bindingMissing();
  const code = access.organisation.regulatoryPackCode ?? null;
  if (code === null) throw bindingMissing();
  const pack: FakeRegulatoryPack | undefined = REGULATORY_PACKS.find(
    (candidate) => candidate.packCode === code,
  );
  if (!pack) throw bindingMissing();

  const onDate = isoOf(record.date);
  const version = (VERSIONS_BY_PACK[code] ?? []).find(
    (candidate) =>
      candidate.effectiveFrom <= onDate &&
      (candidate.effectiveTo === null || onDate <= candidate.effectiveTo),
  );
  if (!version) throw packVersionMissing();

  const parameters = [...version.parameters].sort((a, b) =>
    a.parameter_key < b.parameter_key ? -1 : a.parameter_key > b.parameter_key ? 1 : 0,
  );
  const stored = (key: string) => parameters.find((p) => p.parameter_key === key)?.value;
  return {
    organisation_id: access.organisation.id,
    business_date: record.date,
    market_code: pack.marketCode,
    pack: {
      code: pack.packCode,
      name: pack.name,
      regulator: pack.regulator,
      licence_class: pack.licenceClass,
    },
    version: {
      id: version.id,
      version_number: version.versionNumber,
      effective_from: businessDateOf(version.effectiveFrom),
      effective_to: version.effectiveTo === null ? null : businessDateOf(version.effectiveTo),
    },
    // The chart template scenarios add a language to the pack.
    supported_languages: state.chartTemplates?.languages ?? stored('supported_languages'),
    default_language: stored('default_language'),
    parameters: [
      ...parameters.map((parameter) => ({ ...parameter })),
      ...(state.memberTransfersAllowed === undefined
        ? []
        : [
            {
              parameter_key: 'member_to_member_transfer_allowed',
              value_type: 'BOOLEAN',
              value: state.memberTransfersAllowed,
              source_citation: 'Sample law, section 1',
            },
          ]),
      ...(state.borrowerLimits === undefined
        ? []
        : Object.entries(state.borrowerLimits).map(([kind, value]) => ({
            parameter_key: `single_borrower_${kind}_percent`,
            value_type: 'PERCENT',
            value,
            source_citation: 'Sample law, section 2',
          }))),
    ],
  };
}

/** The pack's languages: the chart template and statement scenarios add one to version 1's. */
export const supportedLanguages = (state: RunState): readonly string[] =>
  state.chartTemplates?.languages ?? ['en'];

export const regulatoryProfileRoutes: Route[] = [
  route('GET', '/api/v1/tenant/regulatory-profile', (context) => {
    const access = requireContext(context);
    // The route's own @PreAuthorize runs first (unnamed refusal), then the service's tenant-context
    // check and its tenant-wide permission check (named refusal).
    requireAuthority(access, ['regulatory_policy.view']);
    requireTenantContext(access);
    requirePermission(access, 'regulatory_policy.view');
    sendJson(context.res, 200, profileFor(context.state, access));
  }),
];
