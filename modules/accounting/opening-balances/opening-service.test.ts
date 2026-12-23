import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BATCH_ID, openingBatch, openingLine } from './opening-fixtures';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn<(path: string) => Promise<unknown>>() }));
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (path: string) => apiGet(path),
  apiGetFresh: (path: string) => apiGet(path),
}));

const service = await import('./opening-service');

const PATH = `/api/v1/accounting/opening-balances/${BATCH_ID}`;

/** Answers the batch reads in turn, and each page of lines from `lines`. */
function serve(
  batches: ReturnType<typeof openingBatch>[],
  lines: ReturnType<typeof openingLine>[],
) {
  const reads = [...batches];
  apiGet.mockImplementation((path) => {
    if (path === PATH) return Promise.resolve(reads.shift());
    const page = Number(new URLSearchParams(path.split('?')[1]).get('page'));
    return Promise.resolve({ items: lines.slice(page * 100, (page + 1) * 100), page: {} });
  });
}
const many = (count: number) =>
  Array.from({ length: count }, (_, index) => openingLine({ lineNumber: index + 1 }));

describe('opening balance service', () => {
  beforeEach(() => {
    apiGet.mockReset();
  });

  it('refuses a malformed id before any request', async () => {
    await expect(service.readOpeningBatch('../tenant')).rejects.toThrow();
    await expect(service.listOpeningLines('x', { page: 0, size: 20 })).rejects.toThrow();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('reads every page of the lines, in order, with the version they belong to', async () => {
    const batch = openingBatch({ lineCount: 250 });
    serve([batch, batch], many(250));
    const read = await service.readAllOpeningLines(BATCH_ID);
    expect(read.complete && read.lines).toHaveLength(250);
    expect(apiGet).toHaveBeenCalledWith(`${PATH}/lines?page=2&size=100`);
    expect(apiGet).toHaveBeenCalledTimes(5);
  });

  it('is not complete when the version moved while reading', async () => {
    serve([openingBatch(), openingBatch({ rowVersion: 4 })], many(2));
    expect(await service.readAllOpeningLines(BATCH_ID)).toEqual({ complete: false });
  });

  it('is not complete when a line is missing', async () => {
    const batch = openingBatch({ lineCount: 3 });
    serve([batch, batch], many(2));
    expect(await service.readAllOpeningLines(BATCH_ID)).toEqual({ complete: false });
  });

  it('is not complete when a line repeats in place of another', async () => {
    const batch = openingBatch({ lineCount: 2 });
    serve([batch, batch], [openingLine(), openingLine()]);
    expect(await service.readAllOpeningLines(BATCH_ID)).toEqual({ complete: false });
  });

  it('fails when any page fails', async () => {
    const batch = openingBatch({ lineCount: 150 });
    apiGet.mockImplementation((path) =>
      path.includes('page=1')
        ? Promise.reject(new Error('down'))
        : Promise.resolve(path === PATH ? batch : { items: many(100), page: {} }),
    );
    await expect(service.readAllOpeningLines(BATCH_ID)).rejects.toThrow('down');
  });
});
