'use client';

import type { Control, FieldValues, Path } from 'react-hook-form';
import {
  DraftPicker,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import type { SettingsFormValues } from '../settlement-account-form';
import type { Choices, LayoutChoices } from '../settlement-account-service';

export const settingsLabels = (currencyCode: string) =>
  ({
    statementLayoutId: 'Statement layout',
    statementExpected: 'A statement is expected every working day',
    payoutLayoutId: 'Payment file layout',
    floatMinimum: `Least to keep (${currencyCode})`,
    floatMaximum: `Most to keep (${currencyCode})`,
  }) as const;

/** A picker's own help, with what its list leaves out. */
export function withLimits(help: string, choices: Choices | null, what: string): string {
  if (choices === null || choices.unread)
    return `${help} The ${what} can't be read now. Reload the page to choose one.`;
  if (choices.truncated)
    return `${help} Only the first ${choices.options.length} ${what} are listed.`;
  return choices.options.length === 0 ? `${help} There are no ${what} yet.` : help;
}

/** The statement, the payment file and how much to keep: what may change while the account is in use. */
export function SettingsFields<V extends FieldValues & SettingsFormValues>({
  control,
  currencyCode,
  layouts,
}: {
  control: Control<V>;
  currencyCode: string;
  layouts: LayoutChoices;
}) {
  const labels = settingsLabels(currencyCode);
  const field = (name: keyof typeof labels) => ({
    control,
    name: name as Path<V>,
    label: labels[name],
  });
  return (
    <>
      <DraftPicker
        {...field('statementLayoutId')}
        options={layouts.statements?.options ?? []}
        help={withLimits(
          'Optional. How the files of its statements are laid out.',
          layouts.statements,
          'statement layouts',
        )}
      />
      <DraftSelect
        {...field('statementExpected')}
        required
        options={[
          { value: 'true', label: 'Yes' },
          { value: 'false', label: 'No' },
        ]}
        help="If yes, a missing statement holds up the end of the day."
      />
      <DraftPicker
        {...field('payoutLayoutId')}
        options={layouts.payouts?.options ?? []}
        help={withLimits(
          'Optional. How a file of payments out of this account is laid out.',
          layouts.payouts,
          'payment file layouts',
        )}
      />
      <DraftTextField
        {...field('floatMinimum')}
        maxLength={24}
        help="Optional. The balance is flagged when it falls below this."
      />
      <DraftTextField
        {...field('floatMaximum')}
        maxLength={24}
        help="Optional. The balance is flagged when it goes above this."
      />
    </>
  );
}
