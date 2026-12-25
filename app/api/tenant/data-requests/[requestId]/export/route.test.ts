import { expect, it, vi } from 'vitest';

const { apiGetStream } = vi.hoisted(() => ({ apiGetStream: vi.fn() }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/auth/require-authenticated-user', () => ({
  requireAuthenticatedUser: () => Promise.resolve({}),
  UnauthenticatedContextRequestError: class extends Error {},
}));
vi.mock('@/lib/api/tenant-api', () => ({ apiGetStream }));

const { GET } = await import('./route');

const ID = '1e800000-0000-4000-8000-000000000001';
const open = (requestId: string) =>
  GET(new Request('http://localhost/'), { params: Promise.resolve({ requestId }) });

it('passes on the file of one request, and builds no path from anything but an id', async () => {
  apiGetStream.mockResolvedValueOnce(
    new Response('{}', { headers: { 'Content-Type': 'application/json' } }),
  );
  const response = await open(ID);
  expect(apiGetStream).toHaveBeenCalledWith(`/api/v1/data-subject-requests/${ID}/export`);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect((await open('../members')).status).toBe(400);
  expect(apiGetStream).toHaveBeenCalledOnce();
});
