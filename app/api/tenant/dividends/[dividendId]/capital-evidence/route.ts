import { proxyFile } from '@/lib/api/file-proxy';
import { UUID_PATTERN } from '@/lib/api/wire';

/** The proof of capital attached to a dividend, same-origin and never previewed. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ dividendId: string }> },
): Promise<Response> {
  const { dividendId } = await params;
  return await proxyFile(() =>
    UUID_PATTERN.test(dividendId)
      ? `/api/v1/dividend-declarations/${dividendId}/capital-evidence`
      : null,
  );
}
