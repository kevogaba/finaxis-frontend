import Paper from '@mui/material/Paper';
import { notFound, redirect } from 'next/navigation';
import { EmptyState } from '@/components/data-display/empty-state';
import { isoTodayIn } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { getOrganisationCountry, getOrganisationTimeZone } from '@/lib/api/lookups';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';
import { PartyChangeForm } from '../../changes/components/party-change-form';
import { keptParties, PARTY_HIDDEN_FIELDS, partyMasks } from '../../changes/kept';
import { MemberReadProblem } from '../../record/components/member-read-problem';
import { getMemberRelatedParties } from '../../record/member-record-service';
import { isoOf } from '../application-schemas';
import {
  blankParty,
  isKnownKind,
  KIND_WORDS,
  kindAt,
  noRoomFor,
  NOMINEE_PARTS,
  relatedPartiesDefaults,
} from '../related-parties-schema';
import { EditDraftPage } from './edit-draft-page';
import { RelatedPartyForm } from './related-party-form';

const DESCRIPTIONS: Partial<Record<string, string>> = {
  NOMINEE: 'A nominee receives a share of what the member leaves.',
  BENEFICIARY: 'A beneficiary is somebody the member provides for.',
};

/** A mask is never a value: the form of a change starts without what is hidden. */
const HIDDEN = { contact: '', guardianContact: '', identificationNumber: '' };

interface EditRelatedPartyPageProps {
  memberId: string;
  /** The kind's part of the address, e.g. `next-of-kin`. */
  kindPath: string;
  /** The person to edit; a new one without it. */
  partyId?: string;
  /** The nominee's share and contact, which have a page beside the rest. */
  share?: boolean;
  /** Takes them off a member's record. */
  remove?: boolean;
}

/** One next of kin, nominee or beneficiary on a page of their own. */
export function EditRelatedPartyPage({
  memberId,
  kindPath,
  partyId,
  share = false,
  remove = false,
}: EditRelatedPartyPageProps) {
  const kind = kindAt(kindPath);
  if (!kind || (share && kind !== 'NOMINEE')) notFound();
  const { one } = KIND_WORDS[kind];
  const title = remove
    ? `Remove ${one}`
    : partyId
      ? `Edit ${one}${share ? "'s share and contact" : ''}`
      : `Add ${one}`;
  const inSteps = kind === 'NOMINEE' && !partyId;
  return (
    <EditDraftPage
      memberId={memberId}
      title={title}
      description={DESCRIPTIONS[kind]}
      proposable
      framedChange
      section={
        inSteps
          ? undefined
          : share
            ? 'Share and contact'
            : one.charAt(0).toUpperCase() + one.slice(1)
      }
    >
      {async ({ contextOrganisationId, proposes }) => {
        const tab = `/members/${memberId}/related-parties`;
        if (remove && !proposes) redirect(tab); // a draft's is asked on the tab
        const [set, businessDate, timeZone, country] = await Promise.all([
          load(getMemberRelatedParties(memberId)),
          load(getBusinessDate()), // refused without `business_date.view`: today stands in
          getOrganisationTimeZone(),
          getOrganisationCountry(),
        ]);
        if (!set.ok) return <MemberReadProblem problem={set.problem} />;
        const noRoom = partyId ? null : noRoomFor(kind, set.value.parties, proposes);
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
        if (index === -1) redirect(tab);
        const draft = { memberId, rowVersion: set.value.rowVersion };
        const today = businessDate.ok ? isoOf(businessDate.value.date) : isoTodayIn(timeZone);
        if (proposes) {
          const own = known[index];
          const part = partyId && kind === 'NOMINEE' ? (share ? 'share' : 'person') : undefined;
          const staying = remove
            ? set.value.parties.filter(({ id }) => id !== partyId)
            : set.value.parties;
          const everybody = parties.map((party) => ({ ...party, ...HIDDEN }));
          return (
            <PartyChangeForm
              key={draft.rowVersion}
              draft={draft}
              kind={kind}
              entryId={partyId}
              defaults={{
                parties: remove
                  ? everybody.filter((_, at) => at !== index)
                  : own
                    ? everybody
                    : [...everybody, blankParty(kind)],
              }}
              index={remove ? -1 : index}
              part={remove ? undefined : part}
              masks={own && partyMasks(own)}
              name={own?.fullName}
              kept={keptParties(
                staying,
                remove ? undefined : partyId,
                part ? NOMINEE_PARTS[part] : PARTY_HIDDEN_FIELDS,
              )}
              today={today}
              country={country}
              contextOrganisationId={contextOrganisationId}
            />
          );
        }
        return (
          <RelatedPartyForm
            key={draft.rowVersion}
            draft={draft}
            defaults={{ parties: partyId ? parties : [...parties, blankParty(kind)] }}
            index={index}
            part={partyId ? (share ? 'share' : 'person') : undefined}
            today={today}
            country={country}
            contextOrganisationId={contextOrganisationId}
          />
        );
      }}
    </EditDraftPage>
  );
}
