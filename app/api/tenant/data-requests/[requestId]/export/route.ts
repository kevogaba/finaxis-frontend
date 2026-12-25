import { proxyFile } from '@/lib/api/file-proxy';
import { UUID_PATTERN } from '@/lib/api/wire';

/** Everything held about the member of an access request, same-origin. The platform decides who may
 * have it, and records each download. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ requestId: string }> },
): Promise<Response> {
  const { requestId } = await params;
  return await proxyFile(() =>
    UUID_PATTERN.test(requestId) ? `/api/v1/data-subject-requests/${requestId}/export` : null,
  );
}
