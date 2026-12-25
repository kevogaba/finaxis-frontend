import { getOrganisationCountry } from '@/lib/api/lookups';
import { countryOptions, withCurrent } from '@/lib/countries';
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
      proposable
    >
      {async ({ member, contextOrganisationId, proposes }) => {
        const country = await getOrganisationCountry();
        return (
          <AddressesForm
            key={member.rowVersion}
            draft={{ memberId, rowVersion: member.rowVersion, proposes }}
            defaults={addressesDefaults(member, country)}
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
