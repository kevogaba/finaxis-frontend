import { z } from 'zod';
import { UUID_PATTERN } from '@/lib/api/wire';
import {
  currencyFractionDigits,
  fractionDigitsOf,
  isPositiveAmount,
  sumAmounts,
  trimTrailingZeros,
} from '@/lib/accounting/money';
import { fromWireDate, toWireDate } from '@/lib/accounting/wire-date';
import { APPROPRIATION_TEXT_MAX, type Appropriation } from './appropriation-contract';
import { MAX_TRANSFERS } from './transfer-account';

const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const SIGNED_AMOUNT = /^-?\d{1,17}(\.\d{1,6})?$/;
const CHOOSE_ACCOUNT = 'Choose an account.';
const AMOUNT_MESSAGE = 'Give an amount above zero, without commas.';

const isAmount = (value: string) => AMOUNT.test(value) && isPositiveAmount(value);

const isoDate = z.iso.date('Choose a date.');

const shape = z.object({
  yearEndDate: isoDate,
  agmDate: isoDate,
  postingDate: isoDate,
  surplusSource: z.enum(['LEDGER', 'DECLARED'], 'Choose where the surplus comes from.'),
  declaredNetSurplus: z.string().trim(),
  statutoryReserveAmount: z
    .string()
    .trim()
    .refine((value) => value === '' || isAmount(value), AMOUNT_MESSAGE),
  transfers: z
    .array(
      z.object({
        accountId: z.string().regex(UUID_PATTERN, CHOOSE_ACCOUNT),
        amount: z.string().trim().refine(isAmount, AMOUNT_MESSAGE),
      }),
    )
    .max(MAX_TRANSFERS, `Add at most ${MAX_TRANSFERS} transfers.`),
  /** The most the members' dividend may take, and the reserve it is set aside in: both or neither. */
  dividendAccountId: z.union([z.literal(''), z.string().regex(UUID_PATTERN, CHOOSE_ACCOUNT)]),
  dividendAmount: z.string().trim(),
  /** The same for the yearly interest on member deposits. */
  depositInterestAccountId: z.union([
    z.literal(''),
    z.string().regex(UUID_PATTERN, CHOOSE_ACCOUNT),
  ]),
  depositInterestAmount: z.string().trim(),
  narrative: z
    .string()
    .trim()
    .max(APPROPRIATION_TEXT_MAX, `Keep the narrative to ${APPROPRIATION_TEXT_MAX} characters.`),
});

export type AppropriationFormValues = z.infer<typeof shape>;

/**
 * What the platform refuses about the form itself, said on its field first. `currency` is `null`
 * when the reader can't see it: the platform then judges the decimal places.
 */
export function appropriationFormSchemaFor(currency: string | null) {
  return shape.superRefine((values, context) => {
    const flag = (path: (string | number)[], message: string) => {
      context.addIssue({ code: 'custom', path, message });
    };
    const dated = (value: string) => isoDate.safeParse(value).success;
    const { yearEndDate, agmDate, postingDate } = values;
    if (dated(yearEndDate) && dated(agmDate) && agmDate <= yearEndDate) {
      flag(['agmDate'], 'The AGM must be after the year end.');
    }
    if (dated(agmDate) && dated(postingDate) && postingDate < agmDate) {
      flag(['postingDate'], "The posting date can't be before the AGM.");
    }

    const checkPlaces = (path: (string | number)[], value: string) => {
      if (currency === null || !SIGNED_AMOUNT.test(value)) return;
      const places = currencyFractionDigits(currency);
      if (fractionDigitsOf(trimTrailingZeros(value)) > places) {
        flag(path, `${currency} amounts have at most ${places} decimal places.`);
      }
    };
    if (values.surplusSource === 'DECLARED') {
      if (SIGNED_AMOUNT.test(values.declaredNetSurplus)) {
        checkPlaces(['declaredNetSurplus'], values.declaredNetSurplus);
      } else {
        flag(
          ['declaredNetSurplus'],
          "Give the year's net surplus, without commas. Start a loss with a minus sign.",
        );
      }
    }
    checkPlaces(['statutoryReserveAmount'], values.statutoryReserveAmount);
    values.transfers.forEach((transfer, index) => {
      checkPlaces(['transfers', index, 'amount'], transfer.amount);
    });
    const purposes = (['dividend', 'depositInterest'] as const).filter(
      (purpose) => values[`${purpose}AccountId`] !== '' || values[`${purpose}Amount`] !== '',
    );
    for (const purpose of purposes) {
      const amount = values[`${purpose}Amount`];
      if (values[`${purpose}AccountId`] === '') flag([`${purpose}AccountId`], CHOOSE_ACCOUNT);
      if (!isAmount(amount)) flag([`${purpose}Amount`], AMOUNT_MESSAGE);
      else checkPlaces([`${purpose}Amount`], amount);
    }
    if (
      values.statutoryReserveAmount === '' &&
      values.transfers.length === 0 &&
      purposes.length === 0
    ) {
      flag(
        ['statutoryReserveAmount'],
        'Give at least one amount: to the statutory reserve, another reserve, the dividend or the interest.',
      );
    }
  });
}

export const blankAppropriation = (): AppropriationFormValues => ({
  yearEndDate: '',
  agmDate: '',
  postingDate: '',
  surplusSource: 'LEDGER',
  declaredNetSurplus: '',
  statutoryReserveAmount: '',
  transfers: [],
  dividendAccountId: '',
  dividendAmount: '',
  depositInterestAccountId: '',
  depositInterestAmount: '',
  narrative: '',
});

/** A draft as the form edits it. */
export function formValuesOf(appropriation: Appropriation): AppropriationFormValues {
  const lines = appropriation.lines ?? [];
  const declared = appropriation.surplusSource === 'DECLARED';
  const dividend = lines.find((line) => line.kind === 'DIVIDEND');
  const interest = lines.find((line) => line.kind === 'DEPOSIT_INTEREST');
  return {
    yearEndDate: fromWireDate(appropriation.yearEndDate),
    agmDate: fromWireDate(appropriation.agmDate),
    postingDate: fromWireDate(appropriation.postingDate),
    surplusSource: declared ? 'DECLARED' : 'LEDGER',
    declaredNetSurplus: declared ? appropriation.netSurplus : '',
    statutoryReserveAmount: lines.find((line) => line.kind === 'STATUTORY_RESERVE')?.amount ?? '',
    transfers: lines
      .filter((line) => line.kind === 'RESERVE_TRANSFER')
      .map(({ accountId, amount }) => ({ accountId, amount })),
    dividendAccountId: dividend?.accountId ?? '',
    dividendAmount: dividend?.amount ?? '',
    depositInterestAccountId: interest?.accountId ?? '',
    depositInterestAmount: interest?.amount ?? '',
    narrative: appropriation.narrative ?? '',
  };
}

/** The platform's body. A figure left over from a switch back to the ledger is never sent. */
export function appropriationBody(values: AppropriationFormValues) {
  return {
    year_end_date: toWireDate(values.yearEndDate),
    agm_date: toWireDate(values.agmDate),
    posting_date: toWireDate(values.postingDate),
    surplus_source: values.surplusSource,
    declared_net_surplus: values.surplusSource === 'DECLARED' ? values.declaredNetSurplus : null,
    statutory_reserve_amount: values.statutoryReserveAmount || null,
    transfers: values.transfers.map((transfer) => ({
      gl_account_id: transfer.accountId,
      amount: transfer.amount,
    })),
    dividend: values.dividendAccountId
      ? { gl_account_id: values.dividendAccountId, amount: values.dividendAmount }
      : null,
    deposit_interest: values.depositInterestAccountId
      ? { gl_account_id: values.depositInterestAccountId, amount: values.depositInterestAmount }
      : null,
    narrative: values.narrative.trim() || null,
  };
}

/** What the form takes out of retained earnings so far; anything half-typed is left out. */
export function formTotal(
  values: Pick<
    AppropriationFormValues,
    'statutoryReserveAmount' | 'transfers' | 'dividendAmount' | 'depositInterestAmount'
  >,
): string {
  return sumAmounts(
    [
      values.statutoryReserveAmount,
      ...values.transfers.map((transfer) => transfer.amount),
      values.dividendAmount,
      values.depositInterestAmount,
    ]
      .map((amount) => amount.trim())
      .filter((amount) => AMOUNT.test(amount)),
  );
}

/** The values travel as one JSON string, since FormData holds no arrays. */
export function valuesFromForm(input: unknown): unknown {
  if (typeof input !== 'object' || input === null || !('valuesJson' in input)) return input;
  const { valuesJson, ...rest } = input;
  try {
    const values: unknown = typeof valuesJson === 'string' ? JSON.parse(valuesJson) : null;
    return typeof values === 'object' ? { ...values, ...rest } : rest;
  } catch {
    // Left empty: the schema then refuses the missing fields.
    return rest;
  }
}
