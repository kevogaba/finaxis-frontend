import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadFile } from './download-file';

describe('downloadFile', () => {
  const click = vi.fn();
  let saved = '';
  beforeEach(() => {
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() }),
    );
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved = this.download;
      click();
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    click.mockReset();
  });
  const answer = (response: Response) => {
    vi.stubGlobal('fetch', () => Promise.resolve(response));
  };

  it("saves the file under the platform's name, or the fallback", async () => {
    answer(
      new Response('a,b', {
        headers: { 'Content-Disposition': 'attachment; filename="trial-balance-x.csv"' },
      }),
    );
    expect(await downloadFile('/x', 'fallback.csv')).toEqual({ ok: true });
    expect(saved).toBe('trial-balance-x.csv');
    answer(new Response('a,b'));
    await downloadFile('/x', 'fallback.csv');
    expect(saved).toBe('fallback.csv');
    expect(click).toHaveBeenCalledTimes(2);
  });

  it('answers a refusal with its status and code, and saves nothing', async () => {
    answer(Response.json({ code: 'rate_limit_exceeded' }, { status: 429 }));
    expect(await downloadFile('/x', 'f.csv')).toEqual({
      ok: false,
      status: 429,
      code: 'rate_limit_exceeded',
    });
    answer(new Response('<html>', { status: 500 }));
    expect(await downloadFile('/x', 'f.csv')).toEqual({ ok: false, status: 500, code: null });
    expect(click).not.toHaveBeenCalled();
  });

  it('answers a lost connection as a failure instead of throwing', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('network')));
    expect(await downloadFile('/x', 'f.csv')).toEqual({ ok: false, status: 502, code: null });
  });
});
