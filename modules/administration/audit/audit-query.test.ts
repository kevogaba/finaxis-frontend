import { describe, expect, it } from 'vitest';
import {
  SEARCH_TOO_SHORT,
  SEARCH_WINDOW,
  auditApiPath,
  auditExportFilters,
  parseAuditQuery,
  searchError,
} from './audit-query';

const USER_ID = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';

describe('audit query', () => {
  it('keeps valid filters and paging', () => {
    const query = parseAuditQuery(
      new URLSearchParams(
        `entityType=USER&action=user.invite&actorId=${USER_ID}&occurredFrom=2026-09-01T00:00:00.000Z&page=2&size=50`,
      ),
    );
    expect(query).toEqual({
      entityType: 'USER',
      action: 'user.invite',
      actorId: USER_ID,
      occurredFrom: '2026-09-01T00:00:00.000Z',
      page: 2,
      size: 50,
    });
  });

  it('drops unknown entity types, malformed ids and instants, and bad paging', () => {
    expect(
      parseAuditQuery(
        new URLSearchParams('entityType=NOPE&actorId=x&occurredTo=yesterday&page=-1&size=7'),
      ),
    ).toEqual({ page: 0, size: 20 });
  });

  it('builds the snake_case API path', () => {
    expect(auditApiPath({ entityType: 'BRANCH', page: 1, size: 20 })).toBe(
      '/api/v1/tenant/audit-events?entity_type=BRANCH&page=1&size=20',
    );
  });

  it('maps every filter to its snake_case wire name', () => {
    expect(
      auditApiPath({
        entityType: 'USER',
        entityId: 'e1111111-1111-4111-8111-111111111111',
        actorId: 'a2222222-2222-4222-8222-222222222222',
        action: 'user.invite',
        occurredFrom: '2026-09-01T00:00:00.000Z',
        occurredTo: '2026-09-02T00:00:00.000Z',
        page: 1,
        size: 20,
      }),
    ).toBe(
      '/api/v1/tenant/audit-events' +
        '?entity_type=USER' +
        '&entity_id=e1111111-1111-4111-8111-111111111111' +
        '&actor_id=a2222222-2222-4222-8222-222222222222' +
        '&action=user.invite' +
        '&occurred_from=2026-09-01T00%3A00%3A00.000Z' +
        '&occurred_to=2026-09-02T00%3A00%3A00.000Z' +
        '&page=1&size=20',
    );
  });
});

describe('audit query: BG-16 filters', () => {
  const BRANCH = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5c';

  it('parses outcome, severity, branch, actor type and text, dropping what is unknown', () => {
    const query = parseAuditQuery(
      new URLSearchParams(
        `outcome=DENIED&minSeverity=HIGH&branchId=${BRANCH}&actorType=SYSTEM&q=%20suspend%20`,
      ),
    );
    expect(query).toMatchObject({
      outcome: 'DENIED',
      minSeverity: 'HIGH',
      branchId: BRANCH,
      actorType: 'SYSTEM',
      q: 'suspend',
    });
    const bad = parseAuditQuery(
      new URLSearchParams('outcome=nope&minSeverity=urgent&branchId=x&actorType=bot'),
    );
    expect(bad.outcome ?? bad.minSeverity ?? bad.branchId ?? bad.actorType).toBeUndefined();
  });

  it('sends the new filters, the subject and a valid search on the wire', () => {
    const path = auditApiPath({
      outcome: 'DENIED',
      minSeverity: 'HIGH',
      branchId: BRANCH,
      actorType: 'USER',
      subjectUserId: USER_ID,
      q: 'deny',
      occurredFrom: '2026-09-01T00:00:00.000Z',
      occurredTo: '2026-09-05T00:00:00.000Z',
      page: 0,
      size: 20,
    });
    expect(path).toContain('outcome=DENIED&min_severity=HIGH');
    expect(path).toContain(`branch_id=${BRANCH}&actor_type=USER`);
    expect(path).toContain(`subject_user_id=${USER_ID}`);
    expect(path).toContain('q=deny');
  });

  it('names why a search cannot run, and holds it back from the wire', () => {
    expect(searchError({ q: 'ab', occurredFrom: '2026-09-01T00:00:00.000Z' })).toBe(
      SEARCH_TOO_SHORT,
    );
    expect(searchError({ q: 'abc' })).toBe(SEARCH_WINDOW);
    expect(
      searchError({
        q: 'abc',
        occurredFrom: '2026-01-01T00:00:00.000Z',
        occurredTo: '2026-03-01T00:00:00.000Z',
      }),
    ).toBe(SEARCH_WINDOW);
    expect(
      searchError({
        q: 'abc',
        occurredFrom: '2026-09-01T00:00:00.000Z',
        occurredTo: '2026-09-20T00:00:00.000Z',
      }),
    ).toBeNull();
    expect(searchError({})).toBeNull();
    expect(auditApiPath({ q: 'ab', page: 0, size: 20 })).not.toContain('q=');
  });

  it('carries the new filters into the export', () => {
    expect(
      auditExportFilters({
        outcome: 'FAILURE',
        minSeverity: 'LOW',
        branchId: BRANCH,
        actorType: 'USER',
        page: 0,
        size: 20,
      }),
    ).toEqual({ outcome: 'FAILURE', min_severity: 'LOW', branch_id: BRANCH, actor_type: 'USER' });
  });

  it('carries the text search and the subject into the export, but not a search too short', () => {
    const base = { page: 0, size: 20 };
    expect(auditExportFilters({ ...base, q: 'suspend', subjectUserId: USER_ID })).toEqual({
      q: 'suspend',
      subject_user_id: USER_ID,
    });
    expect(auditExportFilters({ ...base, q: 'su' })).toEqual({});
  });
});
