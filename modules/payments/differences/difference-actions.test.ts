import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const { apiPost } = vi.hoisted(() => ({ apiPost: vi.fn<Write>() }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (...args: Parameters<Write>) => apiPost(...args),
}));
// Validates and runs as the real one does; a refusal carries its code.
class Refused extends Error {}
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: async (
    schema: z.ZodType,
    formData: FormData,
    run: (input: unknown) => Promise<unknown>,
  ) => {
    const parsed = schema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return { ok: false, code: 'validation_failed', fieldErrors: {} };
    try {
      await run(parsed.data);
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      return { ok: false, formError: 'Generic.', fieldErrors: {}, code: error.message };
    }
    return { ok: true };
  },
}));

vi.mock('server-only', () => ({}));
interface Row {
  id: string;
}
const { receipts, payouts, journal } = vi.hoisted(() => ({
  receipts: vi.fn<() => Promise<{ items: Row[] }>>(),
  payouts: vi.fn<() => Promise<{ items: Row[] }>>(),
  journal: vi.fn<(number: string) => Promise<Row>>(),
}));
vi.mock('../receipts/receipt-service', () => ({ listReceipts: () => receipts() }));
vi.mock('../payouts/payout-service', () => ({ listPayouts: () => payouts() }));
vi.mock('@/modules/accounting/posted-journals/posted-service', () => ({
  getPostedJournalByNumber: (number: string) => journal(number),
  isPostedJournalNotFound: () => false,
}));

const { settleDifference } = await import('./difference-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '5f000000-0000-4000-8000-000000000001';
const FOUND = '5f000000-0000-4000-8000-000000000002';
const settle = (values: Record<string, string>) => {
  const data = new FormData();
  data.set('idempotencyKey', KEY);
  data.set('differenceId', ID);
  data.set(
    'values',
    JSON.stringify({
      ...{ receiptNumber: '', payoutNumber: '', fileId: '', journalNumber: '', note: 'Seen.' },
      ...values,
    }),
  );
  return settleDifference(null, data);
};

beforeEach(() => {
  apiPost.mockReset().mockResolvedValue({});
  receipts.mockReset();
});

describe('settling a difference', () => {
  it('names the receipt, payout, file or journal by its ID', async () => {
    receipts.mockResolvedValue({ items: [{ id: FOUND }] });
    payouts.mockResolvedValue({ items: [{ id: FOUND }] });
    journal.mockResolvedValue({ id: FOUND });
    await settle({ answer: 'RECEIPT', receiptNumber: 'R00000012' });
    await settle({ answer: 'PAYOUT', payoutNumber: 'P00000001' });
    await settle({ answer: 'FILE', fileId: FOUND });
    await settle({ answer: 'JOURNAL', journalNumber: '1005' });
    await settle({ answer: 'ACCEPTED' });
    const matched = (kind: string) => ({
      ...{ resolution: 'MATCHED', record: { kind, record_id: FOUND } },
      ...{ journal_id: null, note: 'Seen.' },
    });
    expect(apiPost.mock.calls.map(([, body]) => body)).toEqual([
      matched('RECEIPT'),
      matched('PAYOUT'),
      matched('PAYOUT_BATCH'),
      { resolution: 'JOURNAL_POSTED', record: null, journal_id: FOUND, note: 'Seen.' },
      { resolution: 'ACCEPTED', record: null, journal_id: null, note: 'Seen.' },
    ]);
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/reconciliation-exceptions/${ID}/resolve`,
      expect.anything(),
      KEY,
    );
  });

  it('writes nothing when no receipt has the number', async () => {
    receipts.mockResolvedValue({ items: [] });
    expect(await settle({ answer: 'RECEIPT', receiptNumber: 'R9' })).toMatchObject({
      ok: false,
      fieldErrors: { receiptNumber: 'No receipt you can view has this number.' },
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('puts a refusal of the record on its field', async () => {
    receipts.mockResolvedValue({ items: [{ id: FOUND }] });
    apiPost.mockRejectedValue(new Refused('payments.reconciliation_record_mismatch'));
    expect(await settle({ answer: 'RECEIPT', receiptNumber: 'R00000012' })).toMatchObject({
      fieldErrors: { receiptNumber: expect.stringContaining('another amount') as string },
    });
  });

  it('explains who may settle it', async () => {
    apiPost.mockRejectedValue(new Refused('payments.reconciliation_not_independent'));
    expect(await settle({ answer: 'ACCEPTED' })).toMatchObject({
      formError: expect.stringContaining('You had a part in this money') as string,
    });
  });
});
