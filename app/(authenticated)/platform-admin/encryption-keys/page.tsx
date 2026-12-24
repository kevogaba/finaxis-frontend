import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { PageHeader } from '@/components/shell/page-header';
import { RewrapKeysPanel } from '@/modules/platform-administration/data-keys/components/rewrap-keys-panel';
import { canRotateDataKey } from '@/modules/platform-administration/data-keys/data-key-rules';

export const metadata: Metadata = { title: 'Encryption keys' };

/** The key work that covers every institution. One institution's versions are on its own record. */
export default async function EncryptionKeysPage() {
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;

  return (
    <>
      <PageHeader
        eyebrow="Platform administration"
        title="Encryption keys"
        description="Key work that covers every institution. Rotate or destroy one institution's key on its own record."
      />
      <PageStack>
        {canRotateDataKey(permissionHolder(resolved?.profile)) ? (
          <RewrapKeysPanel contextOrganisationId={resolved?.context.organization.id} />
        ) : (
          <Paper>
            <ForbiddenState />
          </Paper>
        )}
      </PageStack>
    </>
  );
}
