import { proxyFile } from '@/lib/api/file-proxy';
import { UUID_PATTERN } from '@/lib/api/wire';

/** What the check of an import found, same-origin: lines, columns and codes, nothing of the file. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ importId: string }> },
): Promise<Response> {
  const { importId } = await params;
  return await proxyFile(() =>
    UUID_PATTERN.test(importId) ? `/api/v1/member-imports/${importId}/report` : null,
  );
}
