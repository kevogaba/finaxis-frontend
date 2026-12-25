import Paper from '@mui/material/Paper';
import { notFound, redirect } from 'next/navigation';
import { EmptyState } from '@/components/data-display/empty-state';
import { isoTodayIn } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { getOrganisationCountry, getOrganisationTimeZone } from '@/lib/api/lookups';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';
import { MemberReadProblem } from '../../record/components/member-read-problem';
import { getMemberRelatedParties } from '../../record/member-record-service';
import { isoOf } from '../application-schemas';
import {
  blankParty,
  isKnownKind,
  KIND_WORDS,
  kindAt,
  noRoomFor,
  relatedPartiesDefaults,
} from '../related-parties-schema';
import { EditDraftPage } from './edit-draft-page';
import { RelatedPartyForm } from './related-party-form';

const DESCRIPTIONS: Partial<Record<string, string>> = {
  NOMINEE: 'A nominee receives a share of what the member leaves.',
  BENEFICIARY: 'A beneficiary is somebody the member provides for.',
};

interface EditRelatedPartyPageProps {
  memberId: string;
  /** The kind's part of the address, e.g. `next-of-kin`. */
  kindPath: string;
  /** The person to edit; a new one without it. */
  partyId?: string;
  /** The nominee's share and contact, which have a page beside the rest. */
  share?: boolean;
}

/** One next of kin, nominee or beneficiary on a page of their own. */
export function EditRelatedPartyPage({
  memberId,
  kindPath,
  partyId,
  share = false,
}: EditRelatedPartyPageProps) {
  const kind = kindAt(kindPath);
  if (!kind || (share && kind !== 'NOMINEE')) notFound();
  const { one } = KIND_WORDS[kind];
  const title = partyId ? `Edit ${one}${share ? "'s share and contact" : ''}` : `Add ${one}`;
  const inSteps = kind === 'NOMINEE' && !partyId;
  return (
    <EditDraftPage
      memberId={memberId}
      title={title}
      description={DESCRIPTIONS[kind]}
      section={
        inSteps
          ? undefined
          : share
            ? 'Share and contact'
            : one.charAt(0).toUpperCase() + one.slice(1)
      }
    >
      {async ({ contextOrganisationId }) => {
        const [set, businessDate, timeZone, country] = await Promise.all([
          load(getMemberRelatedParties(memberId)),
          load(getBusinessDate()), // refused without `business_date.view`: today stands in
          getOrganisationTimeZone(),
          getOrganisationCountry(),
        ]);
        if (!set.ok) return <MemberReadProblem problem={set.problem} />;
        const noRoom = partyId ? null : noRoomFor(kind, set.value.parties);
        if (noRoom !== null) {
          return (
            <Paper>
              <EmptyState title="Nobody can be added now" description={noRoom} />
            </Paper>
          );
        }
        // The kinds the form knows, in the order `relatedPartiesDefaults` keeps them.
        const known = set.value.parties.filter((party) => isKnownKind(party.kind));
        const { parties } = relatedPartiesDefaults(known);
        const index = partyId
          ? known.findIndex((party) => party.id === partyId && party.kind === kind)
          : parties.length;
        // Every change gives a person a new id: an address from before it leads to who is recorded.
        if (index === -1) redirect(`/members/${memberId}/related-parties`);
        return (
          <RelatedPartyForm
            key={set.value.rowVersion}
            draft={{ memberId, rowVersion: set.value.rowVersion }}
            defaults={{ parties: partyId ? parties : [...parties, blankParty(kind)] }}
            index={index}
            part={partyId ? (share ? 'share' : 'person') : undefined}
            today={businessDate.ok ? isoOf(businessDate.value.date) : isoTodayIn(timeZone)}
            country={country}
            contextOrganisationId={contextOrganisationId}
          />
        );
      }}
    </EditDraftPage>
  );
}
