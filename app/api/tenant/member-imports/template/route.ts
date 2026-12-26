import { proxyFile } from '@/lib/api/file-proxy';

/** The layout of an import file, same-origin. The platform decides who may have it. */
export async function GET(): Promise<Response> {
  return await proxyFile(() => '/api/v1/member-imports/template');
}
