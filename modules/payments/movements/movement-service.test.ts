import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';
import { arrivalsOf } from './movement-service';

const { listStatements, listStatementLines } = vi.hoisted(() => ({
  listStatements: vi.fn(),
  listStatementLines: vi.fn(),
}));
vi.mock('next/headers', () => ({ headers: vi.fn(() => Promise.resolve(new Headers())) }));
vi.mock('../statements/statement-service', () => ({ listStatements, listStatementLines }));

const holding = (...permissions: string[]) => ({
  permissions,
  tenantPermissions: permissions,
  branchPermissions: {},
});
const reader = holding('statement.view');
const line = {
  ...{ id: 'l1', direction: 'IN', amount: '500.00', bookedOn: '07-09-2026' },
  ...{ details: 'Cash deposit', reference: null },
};

beforeEach(() => {
  listStatements.mockReset();
  listStatementLines.mockReset();
  listStatements.mockResolvedValue({
    items: [
      { id: 's1', status: 'MATCHED' },
      { id: 's2', status: 'PARSED' },
      { id: 's3', status: 'REFUSED' },
    ],
  });
});

describe('the lines that may show money that arrived', () => {
  it('are those coming in for exactly that much', async () => {
    listStatementLines
      .mockResolvedValueOnce({ items: [line, { ...line, id: 'l2', direction: 'OUT' }] })
      .mockResolvedValueOnce({ items: [{ ...line, id: 'l3', amount: '5.00' }] });
    const lines = await arrivalsOf('a1', '500.00', reader);
    expect(lines?.ok && lines.value.map(({ value }) => value)).toEqual(['l1']);
    expect(listStatementLines).toHaveBeenCalledTimes(2);
  });

  it('are not taken for none when one statement can’t be read', async () => {
    listStatementLines
      .mockResolvedValueOnce({ items: [] })
      .mockRejectedValueOnce(new BackendApiError(503, {}));
    await expect(arrivalsOf('a1', '500.00', reader)).resolves.toMatchObject({ ok: false });
    listStatements.mockRejectedValueOnce(new BackendApiError(503, {}));
    await expect(arrivalsOf('a1', '500.00', reader)).resolves.toMatchObject({ ok: false });
  });

  it('are not looked for without a view of statements', async () => {
    await expect(arrivalsOf('a1', '500.00', holding())).resolves.toBeNull();
  });
});
