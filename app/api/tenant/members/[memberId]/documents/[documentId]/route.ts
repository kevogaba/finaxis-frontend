import { proxyFile } from '@/lib/api/file-proxy';
import { UUID_PATTERN } from '@/lib/api/wire';

/**
 * One document of a member, same-origin. The platform decides who may open it (`member.view`, and
 * `member_document.view` for all but a photo and a signature) and records each opening it has to.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ memberId: string; documentId: string }> },
): Promise<Response> {
  const { memberId, documentId } = await params;
  return await proxyFile(() =>
    [memberId, documentId].every((id) => UUID_PATTERN.test(id))
      ? `/api/v1/members/${memberId}/documents/${documentId}/content`
      : null,
  );
}
