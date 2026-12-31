import { proxyFile } from '@/lib/api/file-proxy';
import { UUID_PATTERN } from '@/lib/api/wire';
import { DECLARATIONS_API } from '@/modules/deposits/interest/interest-query';

/** The minute attached to a year's interest, same-origin and never previewed. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ declarationId: string }> },
): Promise<Response> {
  const { declarationId } = await params;
  return await proxyFile(() =>
    UUID_PATTERN.test(declarationId) ? `${DECLARATIONS_API}/${declarationId}/meeting-minute` : null,
  );
}
