import { describe, expect, it, vi } from 'vitest';

const apiGet = vi.fn();
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));

const { activeEmployerOptions, getEmployer, listEmployers, registeredEmployerOptions } =
  await import('./employer-service');
const { employerOptionPageSchema, employerPageSchema, employerSchema } =
  await import('./employer-contract');

const ID = '2a000000-0000-4000-8000-000000000001';

describe('employer service', () => {
  it('lists one bounded page, and reads one employer by its id', async () => {
    apiGet.mockResolvedValue('parsed');
    await expect(listEmployers({ page: 0, size: 20 })).resolves.toBe('parsed');
    expect(apiGet).toHaveBeenLastCalledWith(
      '/api/v1/tenant/employers?page=0&size=20',
      employerPageSchema,
    );
    await expect(getEmployer(ID)).resolves.toBe('parsed');
    expect(apiGet).toHaveBeenLastCalledWith(`/api/v1/tenant/employers/${ID}`, employerSchema);
  });

  it('never sends a malformed id', async () => {
    apiGet.mockClear();
    await expect(getEmployer('../members')).rejects.toThrow();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('offers the active employers by name, and says when it stopped short', async () => {
    const page = (names: string[], hasNext: boolean) => ({
      items: names.map((name) => ({ id: `id-${name}`, name, code: name.slice(0, 1) })),
      page: { hasNext },
    });
    apiGet.mockReset().mockResolvedValueOnce(page(['Tea', 'Schools'], false));
    await expect(activeEmployerOptions()).resolves.toEqual({
      options: [
        { value: 'id-Schools', label: 'Schools (S)' },
        { value: 'id-Tea', label: 'Tea (T)' },
      ],
      capped: false,
    });
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/tenant/employers/capture-options?page=0&size=100',
      employerOptionPageSchema,
    );
    apiGet.mockReset().mockResolvedValue(page(['Tea'], true));
    await expect(activeEmployerOptions()).resolves.toMatchObject({ capped: true });
    expect(apiGet).toHaveBeenCalledTimes(5);
  });

  it('offers them from the register to a reader who captures no members', async () => {
    apiGet.mockReset().mockResolvedValueOnce({
      items: [{ id: 'id-Tea', name: 'Tea', code: 'T' }],
      page: { hasNext: false },
    });
    await expect(registeredEmployerOptions()).resolves.toEqual({
      options: [{ value: 'id-Tea', label: 'Tea (T)' }],
      capped: false,
    });
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/tenant/employers?status=ACTIVE&page=0&size=100',
      employerPageSchema,
    );
  });
});
