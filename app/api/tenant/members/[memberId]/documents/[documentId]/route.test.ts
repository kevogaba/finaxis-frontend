import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiGetStream } = vi.hoisted(() => ({ apiGetStream: vi.fn() }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/auth/require-authenticated-user', () => ({
  requireAuthenticatedUser: () => Promise.resolve({}),
  UnauthenticatedContextRequestError: class extends Error {},
}));
vi.mock('@/lib/api/tenant-api', () => ({ apiGetStream }));

const { GET } = await import('./route');

const MEMBER = '1e000000-0000-4000-8000-000000000001';
const DOCUMENT = '1e600000-0000-4000-8000-000000000001';
const open = (memberId: string, documentId: string) =>
  GET(new Request('http://localhost/'), { params: Promise.resolve({ memberId, documentId }) });

describe('GET one document of a member', () => {
  beforeEach(() => apiGetStream.mockReset());

  it('passes the file on as an attachment nothing keeps', async () => {
    apiGetStream.mockResolvedValueOnce(
      new Response('png', {
        headers: { 'Content-Type': 'image/png', 'Content-Disposition': 'attachment' },
      }),
    );
    const response = await open(MEMBER, DOCUMENT);
    expect(apiGetStream).toHaveBeenCalledWith(
      `/api/v1/members/${MEMBER}/documents/${DOCUMENT}/content`,
    );
    expect(await response.text()).toBe('png');
    expect(Object.fromEntries(response.headers)).toMatchObject({
      'content-type': 'image/png',
      'content-disposition': 'attachment',
      'cache-control': 'no-store',
    });
  });

  it('never builds a path from anything but ids', async () => {
    expect((await open(MEMBER, '../../employers')).status).toBe(400);
    expect(apiGetStream).not.toHaveBeenCalled();
  });
});
