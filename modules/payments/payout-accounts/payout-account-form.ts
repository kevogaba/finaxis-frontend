import { z } from 'zod';
import { isPhoneNumber, PHONE_INVALID } from '@/lib/phone';
import { PAYOUT_ACCOUNT_CHANNELS } from './payout-account-contract';

/** The rules of a member's payout account, read by the form and by its Server Action (platform
 * `PayoutBeneficiaryRules`). */

export const HOLDER_MAX = 100;
export const NUMBER_MAX = 34;
export const BANK_CODE_MAX = 20;

const CODE = /^[A-Za-z0-9]{1,20}$/;

export const payoutAccountFormSchema = z
  .object({
    channel: z.enum(PAYOUT_ACCOUNT_CHANNELS, 'Choose how the member is paid.'),
    holderName: z
      .string()
      .trim()
      .min(1, 'Enter the name on the account.')
      .max(HOLDER_MAX, `Keep the name to ${HOLDER_MAX} characters.`)
      .regex(
        /^$|^\p{L}[\p{L}\p{M}0-9 .,&'/()-]*$/u,
        "Start with a letter, then use letters, digits, spaces and . , & ' / ( ) - only.",
      ),
    number: z.string().trim(),
    bankCode: z.string().trim(),
    branchCode: z.string().trim(),
    phone: z.string(),
    preferred: z.enum(['true', 'false'], 'Choose Yes or No.'),
  })
  .superRefine((values, context) => {
    const refuse = (path: string, message: string) => {
      context.addIssue({ code: 'custom', path: [path], message });
    };
    // What the other kind asks for isn't shown, and isn't sent either.
    if (values.channel === 'MOBILE_MONEY') {
      if (!isPhoneNumber(values.phone)) {
        refuse('phone', values.phone === '' ? 'Enter the phone number.' : PHONE_INVALID);
      }
      return;
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9 /-]{2,32}[A-Za-z0-9]$/.test(values.number)) {
      refuse(
        'number',
        values.number === ''
          ? 'Enter the account number.'
          : 'Use 4 to 34 letters and digits, with spaces, - or / between them.',
      );
    }
    if (!CODE.test(values.bankCode)) {
      refuse(
        'bankCode',
        values.bankCode === ''
          ? "Enter the bank's code."
          : `Use up to ${BANK_CODE_MAX} letters and digits.`,
      );
    }
    if (values.branchCode !== '' && !CODE.test(values.branchCode)) {
      refuse('branchCode', `Use up to ${BANK_CODE_MAX} letters and digits.`);
    }
  });

type PayoutAccountInput = z.output<typeof payoutAccountFormSchema>;
/** What the form holds while it is filled in: a choice not made yet is ''. */
export type PayoutAccountValues = Record<keyof PayoutAccountInput, string>;

export const PAYOUT_ACCOUNT_DEFAULTS: PayoutAccountValues = {
  channel: '',
  holderName: '',
  number: '',
  bankCode: '',
  branchCode: '',
  phone: '',
  preferred: 'true',
};

export const payoutAccountBody = (values: PayoutAccountInput) => {
  const bank = values.channel === 'BANK';
  return {
    channel: values.channel,
    holder_name: values.holderName,
    account: bank ? values.number : values.phone,
    bank_code: bank ? values.bankCode : null,
    branch_code: (bank && values.branchCode) || null,
    preferred: values.preferred === 'true',
  };
};
