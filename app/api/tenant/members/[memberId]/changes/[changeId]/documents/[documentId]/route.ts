import { proxyFile } from '@/lib/api/file-proxy';
import { UUID_PATTERN } from '@/lib/api/wire';

/** One file proposed with a change, same-origin, on the terms of the member's own documents. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ memberId: string; changeId: string; documentId: string }> },
): Promise<Response> {
  const { memberId, changeId, documentId } = await params;
  return await proxyFile(() =>
    [memberId, changeId, documentId].every((id) => UUID_PATTERN.test(id))
      ? `/api/v1/members/${memberId}/changes/${changeId}/documents/${documentId}/content`
      : null,
  );
}
