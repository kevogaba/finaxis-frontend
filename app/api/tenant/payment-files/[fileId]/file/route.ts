import { proxyFile } from '@/lib/api/file-proxy';
import { UUID_PATTERN } from '@/lib/api/wire';

/** A payment file, same-origin. It names members and their accounts, so the platform records every
 * download and nothing keeps a copy on the way. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ fileId: string }> },
): Promise<Response> {
  const { fileId } = await params;
  return await proxyFile(() =>
    UUID_PATTERN.test(fileId) ? `/api/v1/payout-batches/${fileId}/file` : null,
  );
}
