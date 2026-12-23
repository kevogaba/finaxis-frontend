import type { FactsFormValues } from '../facts-schema';

/** The sample amounts as a form sends them. A rate typed before the currency became the
 * organisation's own is left out: the platform refuses one there. */
export function factsFormData(
  values: FactsFormValues,
  functionalCurrency: string | null,
  contextOrganisationId: string | undefined,
): FormData {
  const formData = new FormData();
  formData.set('mappingSetId', values.mappingSetId);
  formData.set(
    'facts',
    JSON.stringify(
      values.facts.map((fact) =>
        fact.currencyCode === functionalCurrency ? { ...fact, rate: '' } : fact,
      ),
    ),
  );
  if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
  return formData;
}
