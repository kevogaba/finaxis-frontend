'use client';

import { removeEmployment } from '../application-actions';
import { DraftEntryActions } from './draft-entry-actions';
import type { DraftRef } from './use-draft-form';

interface EmploymentActionsProps {
  draft: DraftRef;
  employmentId: string;
  /** The employer's name, with the first day where the member has worked there twice. */
  name: string;
  href: string;
  contextOrganisationId?: string;
}

/** What a draft's author can do with one employment on the tab. */
export function EmploymentActions({
  draft,
  employmentId,
  name,
  href,
  contextOrganisationId,
}: EmploymentActionsProps) {
  return (
    <DraftEntryActions
      draft={draft}
      entry={{ field: 'employmentId', id: employmentId }}
      name={name}
      href={href}
      remove={removeEmployment}
      removeHref={draft.proposes ? `${href}/remove` : undefined}
      description="This employment is taken off the application. The employer stays registered."
      contextOrganisationId={contextOrganisationId}
    />
  );
}
