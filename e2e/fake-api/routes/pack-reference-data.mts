import { requireAuthority, requireContext, requirePlatformContext } from '../access.mts';
import { problem, sendJson, UUID } from '../http.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import { dateParam, wireDate } from './business-calendar.mts';
import {
  CHART_TEMPLATE,
  historyPage,
  templateAccounts,
  templateNotFound,
} from './chart-templates.mts';

/**
 * The platform's reads of a pack's chart templates and reporting lines
 * (`PlatformChartTemplateController`; platform #523 at `d157449`). Migrations write the data, so it
 * is the same in every run, and the platform gives an unknown pack an empty page, not a 404.
 */

const VIEW = 'regulatory_pack.view';
const SCHEMES: readonly string[] = ['CASH_FLOW', 'EQUITY_COMPONENT', 'RETURN_LINE'];
const TEMPLATE_STATUSES: readonly string[] = ['ACTIVE', 'RETIRED'];

/** The Tanzanian tier 3A pack holds the template a tenant is offered, and a retired one before it. */
const TIER3A = CHART_TEMPLATE.pack_id;
export const RETIRED_TEMPLATE_ID = 'c7000000-0000-4000-8000-000000000002';
const TEMPLATES = [
  {
    ...CHART_TEMPLATE,
    id: RETIRED_TEMPLATE_ID,
    code: 'SACCO-FIRST',
    name: 'First SACCO chart',
    status: 'RETIRED',
    effective_from: '01-07-2025',
  },
  CHART_TEMPLATE,
];

type Line = readonly [scheme: string, section: string | null, code: string, en: string, sw: string];
/** From the platform's `V75`. */
const LINES: readonly Line[] = [
  [
    'CASH_FLOW',
    'CASH',
    'CASH_EQUIVALENTS',
    'Cash and cash equivalents',
    'Fedha taslimu na mali zinazolingana nazo',
  ],
  [
    'CASH_FLOW',
    'OPERATING',
    'LOANS_TO_MEMBERS',
    'Change in loans to members',
    'Mabadiliko ya mikopo kwa wanachama',
  ],
  ['CASH_FLOW', 'INVESTING', 'PROPERTY_EQUIPMENT', 'Property and equipment', 'Mali za kudumu'],
  ['CASH_FLOW', 'FINANCING', 'BORROWINGS', 'External borrowing', 'Mikopo kutoka nje'],
  ['EQUITY_COMPONENT', null, 'SHARE_CAPITAL', 'Share capital', 'Mtaji wa hisa'],
  ['EQUITY_COMPONENT', null, 'STATUTORY_RESERVE', 'Statutory reserve', 'Tengo la kisheria'],
];
const LINES_FROM = '2026-01-01';

function requirePlatformView(context: RouteContext): void {
  const access = requireContext(context);
  requireAuthority(access, [VIEW]);
  requirePlatformContext(access);
}

function packParam(context: RouteContext): string | null {
  const id = context.query.get('pack_id');
  if (id !== null && !UUID.test(id)) throw problem(400, 'invalid_parameter', 'Invalid pack_id.');
  return id === null ? null : id.toLowerCase();
}

function oneOf(context: RouteContext, name: string, values: readonly string[]): string | null {
  const value = context.query.get(name);
  if (value !== null && !values.includes(value)) {
    throw problem(400, 'invalid_parameter', `Invalid ${name}.`);
  }
  return value;
}

function templateParam(context: RouteContext): string {
  const id = context.params.id ?? '';
  if (!UUID.test(id)) throw problem(400, 'invalid_parameter', 'The id is not valid.');
  return id.toLowerCase();
}

function templateOr404(id: string) {
  const template = TEMPLATES.find((candidate) => candidate.id === id);
  if (template === undefined) throw templateNotFound();
  return template;
}

const ROOT = '/api/v1/platform/chart-templates';

export const packReferenceDataRoutes: readonly Route[] = [
  route('GET', ROOT, (context) => {
    const packId = packParam(context);
    const status = oneOf(context, 'status', TEMPLATE_STATUSES);
    requirePlatformView(context);
    const rows = TEMPLATES.filter(
      (template) =>
        (packId === null || template.pack_id === packId) &&
        (status === null || template.status === status),
    );
    sendJson(context.res, 200, historyPage(rows, context.query));
  }),

  route('GET', `${ROOT}/:id`, (context) => {
    const id = templateParam(context);
    requirePlatformView(context);
    sendJson(context.res, 200, templateOr404(id));
  }),

  route('GET', `${ROOT}/:id/accounts`, (context) => {
    const id = templateParam(context);
    requirePlatformView(context);
    const page = historyPage(templateAccounts(['en', 'sw']), context.query);
    templateOr404(id);
    sendJson(context.res, 200, page);
  }),

  route('GET', '/api/v1/platform/reporting-lines', (context) => {
    const packId = packParam(context);
    if (packId === null) throw problem(400, 'invalid_parameter', 'pack_id is required.');
    const scheme = oneOf(context, 'scheme', SCHEMES);
    const form = context.query.get('statement_code');
    requirePlatformView(context);
    // No date means today, when the lines are in force.
    const asOf = dateParam(context.query, 'as_of') ?? LINES_FROM;
    const rows = LINES.filter(
      ([lineScheme]) =>
        packId === TIER3A &&
        asOf >= LINES_FROM &&
        (scheme === null || lineScheme === scheme) &&
        (form === null || lineScheme === form),
    ).map(([lineScheme, section, code, en, sw]) => {
      const order = LINES.findIndex((line) => line[0] === lineScheme && line[2] === code) + 1;
      return {
        id: `c7100000-0000-4000-8000-${String(order).padStart(12, '0')}`,
        scheme: lineScheme,
        // As in V75: a statement's form is the scheme itself.
        statement_code: lineScheme,
        section,
        line_code: code,
        parent_line_id: null,
        sign: 1,
        sort_order: order * 10,
        labels: { en, sw },
        effective_from: wireDate(LINES_FROM),
        effective_to: null,
      };
    });
    sendJson(context.res, 200, historyPage(rows, context.query));
  }),
];
