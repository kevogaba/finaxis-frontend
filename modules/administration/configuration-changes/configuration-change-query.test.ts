import { describe, expect, it } from 'vitest';
import { PAGE_SIZES } from '@/lib/api/paging';
import {
  CONFIGURATION_ENTITY_TYPES,
  DEFAULT_CONFIGURATION_CHANGE_PAGE_SIZE,
  configurationChangePath,
  configurationWindowProblem,
  nextDay,
  parseConfigurationChangeQuery,
  zonedDayStart,
} from './configuration-change-query';

const USER_ID = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';

describe('configuration change query', () => {
  it('keeps a known entity type, a user id, dates and paging from the URL', () => {
    const query = parseConfigurationChangeQuery(
      new URLSearchParams(
        `entityType=POSTING_RULE&actorId=${USER_ID}&from=2026-09-01&to=2026-09-30&page=2&size=50`,
      ),
    );
    expect(query).toEqual({
      entityType: 'POSTING_RULE',
      actorId: USER_ID,
      from: '2026-09-01',
      to: '2026-09-30',
      page: 2,
      size: 50,
    });
  });

  it('drops an entity type outside the vocabulary, a malformed id and an impossible date', () => {
    const query = parseConfigurationChangeQuery(
      new URLSearchParams('entityType=TABLE_ROW&actorId=nope&from=2026-02-30&to=30-09-2026'),
    );
    expect(query).toEqual({ page: 0, size: DEFAULT_CONFIGURATION_CHANGE_PAGE_SIZE });
  });

  it('offers the entity types the tenant log writes, not the platform-only holiday', () => {
    expect(CONFIGURATION_ENTITY_TYPES.map((type) => type.value)).toEqual([
      'TENANT_SETTING',
      'GL_ACCOUNT',
      'POSTING_RULE',
      'POSTING_RULE_VERSION',
      'BUSINESS_CALENDAR_CLOSURE',
      'AUTHORITY_LIMIT',
      'ORGANISATION_REGULATORY_BINDING',
      'BYLAW_POLICY_VERSION',
      'MEMBER',
      'MEMBER_ADDRESS',
      'MEMBER_IDENTIFIER',
      'MEMBER_RELATED_PARTY',
      'MEMBER_EMPLOYMENT',
      'MEMBER_SIGNATORY',
      'MEMBER_DOCUMENT',
      'EMPLOYER',
      'NOTIFICATION_TEMPLATE',
    ]);
  });

  it('names what changed on a member', () => {
    const labels = new Map<string, string>(
      CONFIGURATION_ENTITY_TYPES.map((type) => [type.value, type.label]),
    );
    expect(labels.get('MEMBER')).toBe('Member');
    expect(labels.get('MEMBER_ADDRESS')).toBe('Member address');
    expect(labels.get('MEMBER_IDENTIFIER')).toBe('Member identity number or contact');
    expect(labels.get('MEMBER_RELATED_PARTY')).toBe('Next of kin or nominee');
    expect(labels.get('MEMBER_EMPLOYMENT')).toBe('Member employment');
    expect(labels.get('MEMBER_SIGNATORY')).toBe('Member signatory');
    expect(labels.get('MEMBER_DOCUMENT')).toBe('Member document');
    expect(labels.get('EMPLOYER')).toBe('Employer');
    expect(labels.get('NOTIFICATION_TEMPLATE')).toBe('Message template');
  });

  it('defaults to a size the rows-per-page control offers', () => {
    expect(PAGE_SIZES).toContain(DEFAULT_CONFIGURATION_CHANGE_PAGE_SIZE);
    expect(DEFAULT_CONFIGURATION_CHANGE_PAGE_SIZE).toBe(20);
  });

  it('starts a day at its first instant when the zone moves its clocks forward at midnight', () => {
    // America/Santiago's clocks jump from 00:00 to 01:00 on 6 Sep 2026: 04:00Z is the day's start.
    expect(zonedDayStart('2026-09-06', 'America/Santiago')).toBe('2026-09-06T04:00:00.000Z');
    // The day before it is still on standard time (-04:00): its midnight is 04:00Z too.
    expect(zonedDayStart('2026-09-05', 'America/Santiago')).toBe('2026-09-05T04:00:00.000Z');
  });

  it('finds the start of a day in the institution zone, not in UTC', () => {
    // Africa/Nairobi is UTC+3 with no daylight time: 1 Sep 00:00 local is 31 Aug 21:00Z.
    expect(zonedDayStart('2026-09-01', 'Africa/Nairobi')).toBe('2026-08-31T21:00:00.000Z');
    expect(zonedDayStart('2026-09-01', 'UTC')).toBe('2026-09-01T00:00:00.000Z');
  });

  it('adds one calendar day across a month end', () => {
    expect(nextDay('2026-02-28')).toBe('2026-03-01');
    expect(nextDay('2026-12-31')).toBe('2027-01-01');
  });

  it('sends occurred_from inclusive and occurred_to as the next day start (exclusive)', () => {
    const path = configurationChangePath(
      parseConfigurationChangeQuery(
        new URLSearchParams(
          `entityType=GL_ACCOUNT&actorId=${USER_ID}&from=2026-09-01&to=2026-09-30`,
        ),
      ),
      'Africa/Nairobi',
    );
    expect(path).toBe(
      `/api/v1/tenant/configuration-changes?entity_type=GL_ACCOUNT&actor_id=${USER_ID}` +
        '&occurred_from=2026-08-31T21%3A00%3A00.000Z&occurred_to=2026-09-30T21%3A00%3A00.000Z' +
        '&page=0&size=20',
    );
  });

  it('reports an inverted window and sends no dates for it', () => {
    const query = parseConfigurationChangeQuery(
      new URLSearchParams('from=2026-09-10&to=2026-09-01'),
    );
    expect(configurationWindowProblem(query)).toBe('inverted');
    expect(configurationChangePath(query, 'UTC')).not.toContain('occurred_');
  });
});
