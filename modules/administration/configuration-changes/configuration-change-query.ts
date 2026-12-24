import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';

/** The entity types the configuration change log writes (`configuration_change.entity_type`). */
export const CONFIGURATION_ENTITY_TYPES = [
  { value: 'TENANT_SETTING', label: 'Setting' },
  { value: 'GL_ACCOUNT', label: 'GL account' },
  { value: 'POSTING_RULE', label: 'Posting rule' },
  { value: 'POSTING_RULE_VERSION', label: 'Posting rule version' },
  { value: 'BUSINESS_CALENDAR_CLOSURE', label: 'Business closure' },
  { value: 'AUTHORITY_LIMIT', label: 'Authority limit' },
  { value: 'ORGANISATION_REGULATORY_BINDING', label: 'Regulatory pack binding' },
  { value: 'BYLAW_POLICY_VERSION', label: 'By-laws' },
  { value: 'MEMBER', label: 'Member' },
  { value: 'MEMBER_ADDRESS', label: 'Member address' },
  { value: 'MEMBER_IDENTIFIER', label: 'Member identity number or contact' },
  { value: 'MEMBER_RELATED_PARTY', label: 'Next of kin or nominee' },
  { value: 'MEMBER_EMPLOYMENT', label: 'Member employment' },
  { value: 'MEMBER_SIGNATORY', label: 'Member signatory' },
  { value: 'MEMBER_DOCUMENT', label: 'Member document' },
  { value: 'EMPLOYER', label: 'Employer' },
  { value: 'NOTIFICATION_TEMPLATE', label: 'Message template' },
] as const;

/** One of `PAGE_SIZES`, as the audit trail's default is. */
export const DEFAULT_CONFIGURATION_CHANGE_PAGE_SIZE = 20;

const DAY_MS = 86_400_000;

/** `yyyy-MM-dd`, a real calendar day. */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface ConfigurationChangeQuery {
  entityType?: string;
  actorId?: string;
  /** The first day included, in the institution's zone (`yyyy-MM-dd`). */
  from?: string;
  /** The last day included, in the institution's zone (`yyyy-MM-dd`). */
  to?: string;
  page: number;
  size: number;
}

function isCalendarDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function dateParam(params: URLSearchParams, name: string): string | undefined {
  const value = params.get(name);
  return value && isCalendarDate(value) ? value : undefined;
}

/** URL to validated query; anything malformed is dropped rather than sent upstream. */
export function parseConfigurationChangeQuery(params: URLSearchParams): ConfigurationChangeQuery {
  const query: ConfigurationChangeQuery = parsePaging(
    params,
    DEFAULT_CONFIGURATION_CHANGE_PAGE_SIZE,
  );
  const entityType = params.get('entityType');
  if (entityType && CONFIGURATION_ENTITY_TYPES.some((type) => type.value === entityType)) {
    query.entityType = entityType;
  }
  const actorId = params.get('actorId');
  if (actorId && UUID_PATTERN.test(actorId)) query.actorId = actorId;
  const from = dateParam(params, 'from');
  if (from) query.from = from;
  const to = dateParam(params, 'to');
  if (to) query.to = to;
  return query;
}

/** A `to` before its `from` lists nothing; the page says so rather than asking the platform. */
export function configurationWindowProblem(
  query: Pick<ConfigurationChangeQuery, 'from' | 'to'>,
): 'inverted' | null {
  if (query.from !== undefined && query.to !== undefined && query.to < query.from) {
    return 'inverted';
  }
  return null;
}

/** The calendar day after `date` (`yyyy-MM-dd`), by UTC arithmetic on the calendar date alone. */
export function nextDay(date: string): string {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

/** The wall-clock parts of `utcMs` in `timeZone`, as `yyyy-MM-dd` and the offset in ms. */
function wallAt(utcMs: number, timeZone: string): { day: string; offset: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(new Date(utcMs))
      .map((part) => [part.type, part.value]),
  );
  const wallAsUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return { day: `${parts.year}-${parts.month}-${parts.day}`, offset: wallAsUtc - utcMs };
}

/**
 * The first instant of the calendar day `date` (`yyyy-MM-dd`) in `timeZone`. Each offset near the
 * day is tried, since a zone that moves its clocks forward at midnight has no 00:00 that day: the
 * earliest instant whose wall clock reads that day is its start.
 */
export function zonedDayStart(date: string, timeZone: string): string {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const wall = Date.UTC(year, month - 1, day);
  const candidates = [wall - DAY_MS, wall, wall + DAY_MS].map(
    (probe) => wall - wallAt(probe, timeZone).offset,
  );
  const starts = [...new Set(candidates)]
    .filter((instant) => wallAt(instant, timeZone).day === date)
    .sort((a, b) => a - b);
  return new Date(starts[0] ?? wall - wallAt(wall, timeZone).offset).toISOString();
}

/**
 * The list's wire path: the filters the platform names, with `occurred_from` at the start of the
 * `from` day and `occurred_to` at the start of the day after `to` (exclusive), both in the
 * institution's zone. An inverted window sends no dates.
 */
export function configurationChangePath(query: ConfigurationChangeQuery, timeZone: string): string {
  const inverted = configurationWindowProblem(query) !== null;
  return `/api/v1/tenant/configuration-changes${toQueryString({
    entity_type: query.entityType,
    actor_id: query.actorId,
    occurred_from: query.from && !inverted ? zonedDayStart(query.from, timeZone) : undefined,
    occurred_to: query.to && !inverted ? zonedDayStart(nextDay(query.to), timeZone) : undefined,
    page: query.page,
    size: query.size,
  })}`;
}
