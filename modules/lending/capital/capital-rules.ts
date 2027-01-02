import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { basisPointsAsPercent, convertAmount } from '@/lib/accounting/money';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import type { RegulatoryParameter } from '@/modules/administration/regulatory-profile/profile-contract';
import { proposalActs, type ProposalActs } from '@/modules/payments/proposal-acts';
import type { CapitalFigure } from './capital-contract';

export const CAPITAL_PATH = '/loans/core-capital';
export const NEW_CAPITAL_PATH = `${CAPITAL_PATH}/new`;
export const capitalPath = (figureId: string) => `${CAPITAL_PATH}/${figureId}`;

export const viewsCapital = (holder: PermissionHolder): boolean =>
  canTenantWide(holder, 'core_capital.view');
export const proposesCapital = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews(['core_capital.propose']));

/** What this person can do to a figure that waits for a second person. */
export const capitalActs = (
  figure: Pick<CapitalFigure, 'status' | 'proposedBy'>,
  callerId: string,
  holder: PermissionHolder,
  secondPerson: SwitchState,
): ProposalActs =>
  figure.status === 'PENDING'
    ? proposalActs({
        proposedBy: figure.proposedBy,
        callerId,
        decides: canAllTenantWide(holder, withViews(['core_capital.approve'])),
        proposes: proposesCapital(holder),
        secondPerson,
        subject: 'this figure',
      })
    : { acts: [] };

/** The most the law lets one member owe, as the institution's regulatory pack states it. */
export interface LegalShares {
  /** Percent of core capital, for a loan that the member's own deposits cover in full. */
  secured: string | null;
  /** The same for any other loan. */
  other: string | null;
}

const PERCENT = /^\d{1,3}(\.\d{1,6})?$/;

export function legalSharesOf(parameters: readonly RegulatoryParameter[]): LegalShares {
  const stated = (wanted: string) => {
    const value = parameters.find(({ key }) => key === wanted)?.value;
    const text = typeof value === 'number' ? String(value) : value;
    return typeof text === 'string' && PERCENT.test(text) ? text : null;
  };
  return {
    secured: stated('single_borrower_secured_percent'),
    other: stated('single_borrower_other_percent'),
  };
}

/** `percent` of the figure, rounded down to the currency's own units: it is a limit, and the platform
 * compares with the exact one. */
export const shareOf = (
  { amount, currencyCode }: Pick<CapitalFigure, 'amount' | 'currencyCode'>,
  percent: string,
): string =>
  // Moving the point two places turns basis points into a percentage, and a percentage into a part.
  convertAmount(amount, basisPointsAsPercent(percent), currencyCode, 'down');
