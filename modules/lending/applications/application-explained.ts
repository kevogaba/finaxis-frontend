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

/** Why somebody's decision isn't taken. The first three hold whatever the institution's settings are. */
const DECISIONS: readonly Explained[] = [
  [
    'lending.decider_took_part',
    'You wrote this application down, sent it or decided on it already. Somebody else has to decide here.',
  ],
  [
    'lending.decider_is_interested',
    'You are the applicant, somebody who signs for them, or related to them, so you can’t decide on this loan.',
  ],
  [
    'lending.authority_limit_exceeded',
    'This loan is above what you may approve, or no limit is set for you. Somebody with a higher limit has to decide, or an administrator can set yours under Authority limits.',
  ],
  [
    'lending.appraisal_failed',
    'A check isn’t passed that can’t be set aside here. Check a lower amount, send the application back or refuse it.',
  ],
  [
    'lending.core_capital_missing',
    'The institution’s core capital has to be stated and approved first, under Insiders and capital.',
  ],
  [
    'lending.security_provider_missing',
    'This product asks for guarantors or property, which can’t be confirmed in the system yet. Leave the application waiting, or send it back so the member can apply for another loan.',
  ],
  [
    'lending.security_not_met',
    'There isn’t enough security for this amount. Check a lower amount, or send the application back.',
  ],
];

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
    'lending.changed_loan_invalid',
    'This loan can’t be changed this way. Open the loan and choose again.',
  ],
  [
    'lending.changed_loan_not_running',
    'The loan to change no longer runs. It was repaid or undone since.',
  ],
  [
    'lending.loan_change_pending',
    'Another application to change this loan is still open. Finish or withdraw it first.',
  ],
  [
    'lending.top_up_not_allowed',
    'The rules of this loan don’t let it pay an earlier loan off.',
    { productId: 'Choose another loan.' },
  ],
  [
    'lending.amount_below_what_is_owed',
    'More is owed on the loan now than this application covers. Ask for a little more, or write a new application.',
    { amount: 'Not enough to cover what is owed now.' },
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

/** A refusal of a decision in plain words. Only the platform knows whether a step may set a check aside
 * (LG-9), so what it says depends on whether the person tried to. */
export function explainDecision(result: ActionResult, setAside: boolean): ActionResult {
  if (!result.ok && result.code === 'lending.decision_invalid') {
    return {
      ...result,
      formError:
        result.field !== 'overridden_rules'
          ? 'This can’t be decided here. Reload the page to see where the application is now.'
          : setAside
            ? 'This step can’t set these checks aside. Take the ticks away to pass it on to a later step that can, or send it back or refuse it. If other checks fail now, reload the page.'
            : 'Tick every check that isn’t passed to approve this loan all the same, or send it back or refuse it.',
      fieldErrors: {},
    };
  }
  return explainAll(explainApplication(result), DECISIONS);
}
