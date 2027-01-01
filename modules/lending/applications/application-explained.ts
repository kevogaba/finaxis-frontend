import type { ActionResult } from '@/lib/api/action-result';
import { explainAll, type Explained } from '@/modules/members/applications/draft-input';

/** What an application leaves out, by the platform's name for it. */
const FIELD_NAMES: Readonly<Record<string, string>> = {
  purpose: 'what the loan is for',
  economic_sector: 'the kind of activity',
  insider_declared: 'whether the member is on the board or staff, or a relative',
  credit_consent: "the member's agreement to the credit check",
  'finances.marital_status': 'the marital status',
  'finances.dependants': 'how many people depend on the member',
  'finances.monthly_income': 'the income each month',
  'finances.monthly_deductions': 'what is taken off the pay',
  'finances.monthly_expenses': 'the household costs each month',
  'finances.assets_value': 'the worth of what they own',
  'finances.other_loans': 'whether they owe money to anybody else',
};
/** The form's own field for each of the platform's. */
const FORM_FIELDS: Readonly<Record<string, string>> = {
  amount: 'amount',
  instalments: 'instalments',
  purpose: 'purpose',
  economic_sector: 'activity',
};

const EXPLAINED: readonly Explained[] = [
  [
    'lending.application_stale',
    'This application changed after you opened this page. Nothing was saved.',
  ],
  [
    'lending.application_not_captor',
    'Only the person who wrote this application down can change it.',
  ],
  [
    'lending.application_wrong_state',
    'This application has moved on, so this can no longer be done. Reload the page.',
  ],
  [
    'lending.member_not_eligible',
    "The member can't have a loan now. They may be suspended or leaving, their identity papers may be out of date, or too few of their signatories can sign. Open the member to see why.",
  ],
  [
    'lending.product_not_in_force',
    'This product has no rules in force now, so nobody can apply for it.',
    { productId: 'Choose another loan.' },
  ],
  [
    'lending.policy_not_in_force',
    "The product's approval rules are not in force, so there is nobody to send this to. Ask your administrator to check Approval rules.",
  ],
  [
    'lending.document_limit_reached',
    'This application has 20 papers already. Remove one to add another.',
  ],
  [
    'lending.document_type_not_allowed',
    "This kind of paper can't be added now.",
    { type: 'Choose another kind.' },
  ],
  [
    'regulatory.binding_missing',
    "The institution's legal rules can't be read, so this can't go on. Tell your administrator.",
  ],
  [
    'regulatory.parameter_missing',
    "A legal rule for loans isn't published for this institution yet, so this can't go on. Tell your administrator.",
  ],
  [
    'lending.business_date_missing',
    'The institution has no business date yet. Ask your administrator to open it.',
  ],
  ['idempotency_key_reused', 'Your first try was saved, without what you changed since.'],
];

/** A refusal about an application in plain words, never the platform's own text. */
export function explainApplication(result: ActionResult): ActionResult {
  if (result.ok) return result;
  const { code, field } = result;
  if (code === 'lending.application_incomplete') {
    const name = FIELD_NAMES[field ?? ''];
    return {
      ...result,
      formError: name
        ? `This can't be sent yet. Write down ${name} first.`
        : "This can't be sent yet. Something the law asks for is missing.",
      fieldErrors: {},
    };
  }
  if (code === 'lending.application_invalid') {
    const own = FORM_FIELDS[field ?? ''];
    return {
      ...result,
      formError:
        "The product doesn't allow this loan. Check the amount and the number of payments.",
      fieldErrors: own ? { [own]: 'Not accepted. Check it against what the product allows.' } : {},
    };
  }
  return explainAll(result, EXPLAINED);
}
