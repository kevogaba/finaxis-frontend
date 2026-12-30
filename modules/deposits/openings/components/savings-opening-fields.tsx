'use client';

import type { Control, FieldValues, Path } from 'react-hook-form';
import {
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { ROLL_INSTRUCTIONS } from '../deposit-opening-contract';
import { ROLL_LABELS, type TermKind } from '../deposit-opening-rules';
import type { SavingsDetailsValues } from '../deposit-opening-schemas';

type Name = Exclude<keyof SavingsDetailsValues, 'amount'>;

/** What is asked of an account of this kind, by label and in the order shown. */
export const savingsLabels = (term: TermKind): Partial<Record<Name, string>> => ({
  lastActivityOn: 'Last used by the member',
  accruedInterest: 'Interest owed',
  ...(term === 'NONE' ? {} : { ratePercent: 'Yearly interest rate (%)', placedOn: 'Started on' }),
  ...(term === 'FIXED' || term === 'UNKNOWN'
    ? { maturesOn: 'Ends on', instruction: 'When it ends' }
    : {}),
});

/** What a savings account brings in beside its balance. */
export function SavingsOpeningFields<V extends SavingsDetailsValues & FieldValues>({
  control,
  term,
}: {
  control: Control<V>;
  term: TermKind;
}) {
  const labels = savingsLabels(term);
  const field = (name: Name) => ({ control, name: name as Path<V>, label: labels[name] ?? '' });
  const only = term === 'UNKNOWN' ? 'Only for a fixed or call deposit.' : undefined;
  const fixedOnly = term === 'UNKNOWN' ? 'Only for a fixed deposit.' : undefined;
  return (
    <>
      <DraftTextField
        {...field('lastActivityOn')}
        type="date"
        help="Optional. It decides when the account counts as dormant. Left blank, that counts from the opening date."
      />
      <DraftTextField
        {...field('accruedInterest')}
        maxLength={24}
        help="Optional. Interest it had earned by the opening date but not yet been paid."
      />
      {term !== 'NONE' && (
        <>
          <DraftTextField
            {...field('ratePercent')}
            required={term !== 'UNKNOWN'}
            maxLength={10}
            help={only ?? 'What this deposit was agreed at, such as 10.5.'}
          />
          <DraftTextField
            {...field('placedOn')}
            type="date"
            required={term !== 'UNKNOWN'}
            help={only}
          />
        </>
      )}
      {(term === 'FIXED' || term === 'UNKNOWN') && (
        <>
          <DraftTextField
            {...field('maturesOn')}
            type="date"
            required={term === 'FIXED'}
            help={fixedOnly ?? 'After the opening date. One that ended before is ordinary savings.'}
          />
          <DraftSelect
            {...field('instruction')}
            required={term === 'FIXED'}
            emptyLabel="Not a fixed deposit"
            options={ROLL_INSTRUCTIONS.map((value) => ({ value, label: ROLL_LABELS[value] }))}
            help={fixedOnly ?? 'This can be changed later, on the account.'}
          />
        </>
      )}
    </>
  );
}
