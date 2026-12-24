import { beforeEach, describe, expect, it, vi } from 'vitest';
import { packTemplateSchema, packReportingLineSchema } from './reference-data-contract';
import { parsePackLinesQuery, parsePackTemplatesQuery } from './reference-data-query';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));
const service = await import('./reference-data-service');

const PACK = '18000000-0000-4000-8000-000000000004';
const TEMPLATE = 'c7000000-0000-4000-8000-000000000001';
const called = () => apiGet.mock.calls[0]?.[0] as string;

beforeEach(() => {
  vi.clearAllMocks();
  apiGet.mockResolvedValue({ items: [], page: {} });
});

describe('the wire', () => {
  it("reads a template with its pack and status, and a line with its pack's dates", () => {
    expect(
      packTemplateSchema.parse({
        id: TEMPLATE,
        pack_id: PACK,
        code: 'SACCO-GENERIC',
        version_number: 1,
        name: 'Generic SACCO chart',
        status: 'RETIRED',
        effective_from: '01-01-2026',
      }),
    ).toMatchObject({ packId: PACK, versionNumber: 1, status: 'RETIRED' });
    expect(
      packReportingLineSchema.parse({
        id: TEMPLATE,
        scheme: 'CASH_FLOW',
        statement_code: 'CASH_FLOW',
        section: 'CASH',
        line_code: 'CF_CASH',
        parent_line_id: null,
        sign: 1,
        sort_order: 1,
        labels: { en: 'Cash', sw: 'Fedha' },
        effective_from: '01-01-2026',
        effective_to: null,
      }),
    ).toEqual({
      id: TEMPLATE,
      scheme: 'CASH_FLOW',
      statementCode: 'CASH_FLOW',
      section: 'CASH',
      lineCode: 'CF_CASH',
      labels: { en: 'Cash', sw: 'Fedha' },
      effectiveFrom: '01-01-2026',
      effectiveTo: null,
    });
  });
});

describe('the queries', () => {
  it('drops a value the platform would refuse', () => {
    expect(parsePackTemplatesQuery(new URLSearchParams('status=DRAFT&page=2'))).toEqual({
      page: 2,
      size: 10,
    });
    expect(parsePackTemplatesQuery(new URLSearchParams('status=RETIRED'))).toMatchObject({
      status: 'RETIRED',
    });
    expect(parsePackLinesQuery(new URLSearchParams('scheme=OTHER&as_of=2026-02-30'))).toEqual({
      page: 0,
      size: 20,
    });
  });
});

describe('the reads', () => {
  it("lists one pack's templates, and reads one with its accounts", async () => {
    await service.listPackTemplates(PACK, { status: 'ACTIVE', page: 0, size: 10 });
    expect(called()).toBe(
      `/api/v1/platform/chart-templates?pack_id=${PACK}&status=ACTIVE&page=0&size=10`,
    );
    apiGet.mockClear();
    await service.getPackTemplate(TEMPLATE);
    expect(called()).toBe(`/api/v1/platform/chart-templates/${TEMPLATE}`);
    apiGet.mockClear();
    await service.listPackTemplateAccounts(TEMPLATE, { page: 1, size: 20 });
    expect(called()).toBe(`/api/v1/platform/chart-templates/${TEMPLATE}/accounts?page=1&size=20`);
  });

  it('sends the date as the platform writes dates', async () => {
    const query = parsePackLinesQuery(new URLSearchParams('scheme=CASH_FLOW&as_of=2027-01-31'));
    await service.listPackReportingLines(PACK, query);
    expect(called()).toBe(
      `/api/v1/platform/reporting-lines?pack_id=${PACK}&scheme=CASH_FLOW&as_of=31-01-2027&page=0&size=20`,
    );
  });
});
