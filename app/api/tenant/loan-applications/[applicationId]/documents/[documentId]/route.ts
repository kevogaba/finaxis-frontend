import { proxyFile } from '@/lib/api/file-proxy';
import { UUID_PATTERN } from '@/lib/api/wire';

/**
 * One paper of a loan application, same-origin. The platform decides who may open it
 * (`loan_finances.view`, or the person still writing the application) and records each opening.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ applicationId: string; documentId: string }> },
): Promise<Response> {
  const { applicationId, documentId } = await params;
  return await proxyFile(() =>
    [applicationId, documentId].every((id) => UUID_PATTERN.test(id))
      ? `/api/v1/loan-applications/${applicationId}/documents/${documentId}/content`
      : null,
  );
}
