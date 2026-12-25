import { notFound, redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { EmptyState } from '@/components/data-display/empty-state';
import { load } from '@/lib/api/load';
import { getOrganisationCountry } from '@/lib/api/lookups';
import { isoOf } from '../../applications/application-schemas';
import { EditDraftPage } from '../../applications/components/edit-draft-page';
import { identifierTypesFor } from '../../applications/identity-schema';
import { MemberReadProblem } from '../../record/components/member-read-problem';
import { identifierTypeLabel } from '../../record/member-record-rules';
import { getMemberIdentifiers } from '../../record/member-record-service';
import { identifierAt } from '../change-query';
import { keptIdentifiers } from '../kept';
import { IdentifierChangeForm } from './identifier-change-form';

interface IdentifierChangePageProps {
  memberId: string;
  /** The type's part of the address, e.g. `national-id`; a new one without it. */
  type?: string;
  remove?: boolean;
}

/** One number or contact of an admitted member, on a page of its own. */
export function IdentifierChangePage({
  memberId,
  type: path,
  remove = false,
}: IdentifierChangePageProps) {
  const type = path === undefined ? undefined : identifierAt(path);
  if (path !== undefined && type === undefined) notFound();
  const label = type && identifierTypeLabel(type);
  return (
    <EditDraftPage
      memberId={memberId}
      title={label ? `${remove ? 'Remove' : 'Change'} ${label}` : 'Add number or contact'}
      proposable
    >
      {async ({ member, contextOrganisationId, proposes }) => {
        // A draft's are one form, where its author sees them whole.
        if (!proposes) redirect(`/members/${memberId}/edit/identity`);
        const [set, country] = await Promise.all([
          load(getMemberIdentifiers(memberId)),
          getOrganisationCountry(),
        ]);
        if (!set.ok) {
          return (
            <Paper>
              <MemberReadProblem problem={set.problem} />
            </Paper>
          );
        }
        const { rowVersion, identifiers } = set.value;
        const own = identifiers.find((held) => held.type === type);
        if (type && !own) redirect(`/members/${memberId}/identity`);
        const types = identifierTypesFor(member.memberType).filter(
          (each) => !identifiers.some((held) => held.type === each),
        );
        if (!type && types.length === 0) {
          return (
            <Paper>
              <EmptyState
                title="Nothing can be added"
                description="There is one of each type at most, and every type is recorded. Change one instead."
              />
            </Paper>
          );
        }
        return (
          <IdentifierChangeForm
            key={rowVersion}
            draft={{ memberId, rowVersion }}
            type={type}
            types={types}
            mask={own?.value}
            expiresOn={isoOf(own?.expiresOn ?? null)}
            removes={remove}
            kept={keptIdentifiers(identifiers, type ?? '')}
            country={country}
            contextOrganisationId={contextOrganisationId}
          />
        );
      }}
    </EditDraftPage>
  );
}
