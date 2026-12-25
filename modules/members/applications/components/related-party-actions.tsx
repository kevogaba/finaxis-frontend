'use client';

import Button from '@mui/material/Button';
import NextLink from '@/components/navigation/next-link';
import { removeRelatedParty } from '../application-actions';
import { DraftEntryActions } from './draft-entry-actions';
import type { DraftRef } from './use-draft-form';

interface RelatedPartyActionsProps {
  draft: DraftRef;
  partyId: string;
  name: string;
  /** Where this person is edited. */
  href: string;
  nominee: boolean;
  contextOrganisationId?: string;
}

/** What a draft's author can do with one person on the tab. */
export function RelatedPartyActions({
  draft,
  partyId,
  name,
  href,
  nominee,
  contextOrganisationId,
}: RelatedPartyActionsProps) {
  return (
    <DraftEntryActions
      draft={draft}
      entry={{ field: 'partyId', id: partyId }}
      name={name}
      href={href}
      more={
        nominee && (
          <Button
            size="small"
            variant="outlined"
            component={NextLink}
            href={`${href}/share`}
            aria-label={`Edit share and contact of ${name}`}
            sx={{ whiteSpace: 'nowrap' }}
          >
            Edit share
          </Button>
        )
      }
      remove={removeRelatedParty}
      removeHref={draft.proposes ? `${href}/remove` : undefined}
      description={
        nominee
          ? 'They are taken off this application, and their share with them.'
          : 'They are taken off this application.'
      }
      contextOrganisationId={contextOrganisationId}
    />
  );
}
