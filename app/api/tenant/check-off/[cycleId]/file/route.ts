import { proxyFile } from '@/lib/api/file-proxy';
import { UUID_PATTERN } from '@/lib/api/wire';
import { CYCLES_API } from '@/modules/payments/check-off/cycle-query';

/** The list for an employer, same-origin. It names members and what they pay, so the platform records
 * every download and nothing keeps a copy on the way. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ cycleId: string }> },
): Promise<Response> {
  const { cycleId } = await params;
  return await proxyFile(() =>
    UUID_PATTERN.test(cycleId) ? `${CYCLES_API}/${cycleId}/file` : null,
  );
}
