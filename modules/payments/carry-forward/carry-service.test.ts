import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';
import { holdOnDay } from './carry-service';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock('next/headers', () => ({ headers: vi.fn(() => Promise.resolve(new Headers())) }));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet }));

const reader = {
  permissions: ['statement.view'],
  tenantPermissions: ['statement.view'],
  branchPermissions: {},
};
const nobody = { permissions: [], tenantPermissions: [], branchPermissions: {} };
const late = { open: true, settleBy: '05-09-2026' };
const today = { ok: true as const, value: '2026-09-07' };

beforeEach(() => {
  apiGet.mockReset();
});

describe('whether something holds the day open', () => {
  it('reads what was left open today once it is late', async () => {
    apiGet.mockResolvedValue({ items: [] });
    await expect(holdOnDay(late, today, reader)).resolves.toEqual({
      late: 2,
      left: { ok: true, value: [] },
    });
  });

  it('keeps a failed read apart from nothing left', async () => {
    apiGet.mockRejectedValue(new BackendApiError(503, {}));
    expect(await holdOnDay(late, today, reader)).toMatchObject({ late: 2, left: { ok: false } });
  });

  it('keeps an unknown business date apart from being in time', async () => {
    const problem = { title: 'Down', message: 'Try again.', code: null, requestId: null };
    const unknown = { ok: false as const, problem };
    expect(await holdOnDay(late, unknown, reader)).toEqual({ late: 0, left: unknown });
    expect(await holdOnDay({ ...late, settleBy: null }, unknown, reader)).toMatchObject({
      left: null,
    });
  });

  it('asks nothing while there is time, once it is settled, or for who may not read it', async () => {
    const inTime = { ...late, settleBy: '07-09-2026' };
    expect(await holdOnDay(inTime, today, reader)).toEqual({ late: 0, left: null });
    expect(await holdOnDay({ ...late, open: false }, today, reader)).toEqual({
      late: 0,
      left: null,
    });
    expect(await holdOnDay(late, today, nobody)).toEqual({ late: 2, left: null });
    expect(apiGet).not.toHaveBeenCalled();
  });
});
