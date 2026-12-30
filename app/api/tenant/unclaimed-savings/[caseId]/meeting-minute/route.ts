import { proxyFile } from '@/lib/api/file-proxy';
import { UUID_PATTERN } from '@/lib/api/wire';
import { UNCLAIMED_API } from '@/modules/deposits/unclaimed/unclaimed-query';

/** The minute attached to a case of unclaimed savings, same-origin and never previewed. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ caseId: string }> },
): Promise<Response> {
  const { caseId } = await params;
  return await proxyFile(() =>
    UUID_PATTERN.test(caseId) ? `${UNCLAIMED_API}/${caseId}/meeting-minute` : null,
  );
}
