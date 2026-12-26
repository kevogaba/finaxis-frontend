import type { SelectOption } from '@/lib/countries';
import { documentLabel, documentTypeOptions, replacesDocument } from '../record/documents-rules';

/** What a change takes (`attachableToChange`): what an application does but the proof of payment,
 * and the form somebody signed. */
export const changeFileTypes = (memberType: string): SelectOption[] => [
  ...documentTypeOptions(memberType, []).filter(({ value }) => value !== 'PROOF_OF_PAYMENT'),
  { value: 'SIGNED_FORM', label: documentLabel('SIGNED_FORM') },
];

export interface HeldDocument {
  id: string;
  type: string;
  uploadedAt: string;
}

/** The documents on record that a new one of `type` can take the place of, where there can be more
 * than one. */
export const replaceable = (
  type: string,
  held: readonly HeldDocument[],
  addedOn: (iso: string) => string,
): SelectOption[] =>
  replacesDocument(type)
    ? []
    : held
        .filter((document) => document.type === type)
        .map(({ id, uploadedAt }) => ({
          value: id,
          label: `${documentLabel(type)} added ${addedOn(uploadedAt)}`,
        }));
