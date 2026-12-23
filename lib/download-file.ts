/** How a download ended: saved, or refused with the handler's status and problem code. */
export type DownloadResult = { ok: true } | { ok: false; status: number; code: string | null };

/** The file name the platform chose, or `fallback`. */
function downloadName(disposition: string | null, fallback: string): string {
  const match = disposition ? /filename="([\w.-]+)"/.exec(disposition) : null;
  return match?.[1] ?? fallback;
}

/**
 * Saves a same-origin file through a blob, so a refusal can be read and named on the page, never a
 * browser error page. Never throws: a lost connection is a 502. Browser only.
 */
export async function downloadFile(path: string, fallbackName: string): Promise<DownloadResult> {
  try {
    const response = await fetch(path);
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { code?: string | null } | null;
      return { ok: false, status: response.status, code: body?.code ?? null };
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = downloadName(response.headers.get('Content-Disposition'), fallbackName);
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    return { ok: true };
  } catch {
    return { ok: false, status: 502, code: null };
  }
}
