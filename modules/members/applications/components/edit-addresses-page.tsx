import { countryOptions, withCurrent } from '@/lib/countries';
import { applicationChoices } from '../application-choices';
import { ADDRESS_TITLES, addressesDefaults, type AddressKind } from '../application-schemas';
import { AddressesForm } from './addresses-form';
import { EditDraftPage } from './edit-draft-page';

/** Both addresses in steps, or `only` one of them on a small page of its own. */
export function EditAddressesPage({ memberId, only }: { memberId: string; only?: AddressKind }) {
  return (
    <EditDraftPage
      memberId={memberId}
      title={only ? `Edit ${ADDRESS_TITLES[only].toLowerCase()}` : 'Add addresses'}
      section={only && ADDRESS_TITLES[only]}
    >
      {async ({ member, profile, contextOrganisationId }) => {
        const { marketCode } = await applicationChoices(profile);
        return (
          <AddressesForm
            key={member.rowVersion}
            draft={{ memberId, rowVersion: member.rowVersion }}
            defaults={addressesDefaults(member, marketCode)}
            only={only}
            countries={member.addresses.reduce(
              (options, { countryCode }) => withCurrent(options, countryCode),
              countryOptions(),
            )}
            contextOrganisationId={contextOrganisationId}
          />
        );
      }}
    </EditDraftPage>
  );
}
