import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';
import type { DifferenceDetails } from './difference-contract';
import { filesOfAmount } from './difference-service';

const { listPaymentFiles } = vi.hoisted(() => ({ listPaymentFiles: vi.fn() }));
vi.mock('next/headers', () => ({ headers: vi.fn(() => Promise.resolve(new Headers())) }));
vi.mock('../payment-files/payment-file-service', () => ({ listPaymentFiles }));

const details = {
  difference: { open: true, accountId: 'a1' },
  line: { direction: 'OUT', amount: '300.00' },
} as unknown as DifferenceDetails;
const holding = (...permissions: string[]) => ({
  permissions,
  tenantPermissions: permissions,
  branchPermissions: {},
});
const file = {
  ...{ id: 'f1', accountId: 'a1', status: 'EXPORTED', totalAmount: '300.00', payoutCount: 2 },
  ...{ exportedAt: '2026-09-07T08:00:00Z', proposedAt: '2026-09-06T08:00:00Z' },
};

beforeEach(() => {
  listPaymentFiles.mockReset();
});

describe('the payment files of one amount', () => {
  it('are those made from the account for exactly that much', async () => {
    listPaymentFiles.mockResolvedValue({
      items: [
        file,
        { ...file, id: 'f2', accountId: 'a2' },
        { ...file, id: 'f3', status: 'PENDING' },
      ],
    });
    const files = await filesOfAmount(details, holding('payout.view'), 'UTC');
    expect(files.ok && files.value.map(({ value }) => value)).toEqual(['f1']);
  });

  it('are not taken for none when the read fails', async () => {
    listPaymentFiles.mockRejectedValue(new BackendApiError(503, {}));
    await expect(filesOfAmount(details, holding('payout.view'), 'UTC')).resolves.toMatchObject({
      ok: false,
    });
  });
});
