import type { AppropriationFormValues } from './appropriation-form-schema';

/**
 * The two parts of an appropriation: a step each when it is created, then a small form of its own.
 * Every line is in one part, because the platform judges all their accounts at each save: a draft
 * with two closed accounts could otherwise not be saved from either form.
 */
export const APPROPRIATION_SECTIONS = {
  year: {
    label: 'Year',
    helper: 'The year, its AGM and its surplus',
    edit: 'Edit year and surplus',
    fields: [
      'yearEndDate',
      'agmDate',
      'postingDate',
      'surplusSource',
      'declaredNetSurplus',
      'narrative',
    ],
  },
  lines: {
    label: 'Transfers',
    helper: 'What moves out of retained earnings',
    edit: 'Edit transfers',
    fields: [
      'statutoryReserveAmount',
      'transfers',
      'dividendAccountId',
      'dividendAmount',
      'depositInterestAccountId',
      'depositInterestAmount',
    ],
  },
} as const satisfies Record<
  string,
  {
    label: string;
    helper: string;
    edit: string;
    fields: readonly (keyof AppropriationFormValues)[];
  }
>;

export type AppropriationSection = keyof typeof APPROPRIATION_SECTIONS;

export function isAppropriationSection(value: string): value is AppropriationSection {
  return Object.hasOwn(APPROPRIATION_SECTIONS, value);
}

export const appropriationEditHref = (id: string, section: AppropriationSection) =>
  `/accounting/appropriations/${id}/edit/${section}`;
