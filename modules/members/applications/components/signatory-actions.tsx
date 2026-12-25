'use client';

import { removeSignatory } from '../application-actions';
import { DraftEntryActions } from './draft-entry-actions';
import type { DraftRef } from './use-draft-form';

/** What a draft's author can do with one signatory on the tab. */
export function SignatoryActions({
  draft,
  signatoryId,
  name,
  contextOrganisationId,
}: {
  draft: DraftRef;
  signatoryId: string;
  name: string;
  contextOrganisationId?: string;
}) {
  return (
    <DraftEntryActions
      draft={draft}
      entry={{ field: 'signatoryId', id: signatoryId }}
      name={name}
      href={`/members/${draft.memberId}/edit/signatories/${signatoryId}`}
      remove={removeSignatory}
      description={
        draft.proposes
          ? 'They stop signing for the member once a second person approves it.'
          : "This person no longer signs for the member. Their own record doesn't change."
      }
      contextOrganisationId={contextOrganisationId}
    />
  );
}
