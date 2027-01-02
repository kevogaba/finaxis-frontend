import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { problem, respondToError, sendJson } from './http.mts';
import { matchRoute } from './router.mts';
import type { Route } from './router.mts';
import { accountingRoutes } from './routes/accounting.mts';
import { authorityLimitRoutes } from './routes/authority-limits.mts';
import { bylawRoutes } from './routes/bylaws.mts';
import { savingsTransferRoutes } from './routes/savings-transfers.mts';
import { savingsWithdrawalRoutes } from './routes/savings-withdrawals.mts';
import { sharePaymentRoutes } from './routes/share-payments.mts';
import { dividendRoutes } from './routes/dividends.mts';
import { shareBuildupRoutes } from './routes/share-buildup.mts';
import { shareRequestRoutes } from './routes/share-requests.mts';
import { shareAccountRoutes } from './routes/share-accounts.mts';
import { depositOpeningRoutes } from './routes/deposit-openings.mts';
import { loanApplicationRoutes } from './routes/loan-applications.mts';
import { loanOpeningRoutes } from './routes/loan-openings.mts';
import { shareOpeningRoutes } from './routes/share-openings.mts';
import { depositAccountRoutes } from './routes/deposit-accounts.mts';
import { depositProductRoutes } from './routes/deposit-products.mts';
import { depositRequestRoutes } from './routes/deposit-requests.mts';
import { depositTermRoutes } from './routes/deposit-terms.mts';
import { depositBehindRoutes } from './routes/deposit-behind.mts';
import { coreCapitalRoutes } from './routes/core-capital.mts';
import { loanPayoutRoutes } from './routes/loan-payouts.mts';
import { loanInsiderRoutes } from './routes/loan-insiders.mts';
import { loanPolicyRoutes } from './routes/loan-policies.mts';
import { loanProductRoutes } from './routes/loan-products.mts';
import { loanOffsetRoutes } from './routes/loan-offsets.mts';
import { loanWaiverRoutes } from './routes/loan-waivers.mts';
import { loanRoutes } from './routes/loans.mts';
import { depositLeavingRoutes } from './routes/deposit-leaving.mts';
import { unclaimedSavingsRoutes } from './routes/unclaimed-savings.mts';
import { depositInterestRoutes } from './routes/deposit-interest.mts';
import { standingInstructionRoutes } from './routes/standing-instructions.mts';
import { shareProductRoutes } from './routes/share-products.mts';
import { messageTemplateRoutes } from './routes/message-templates.mts';
import { businessCalendarRoutes } from './routes/business-calendar.mts';
import { dataRequestRoutes } from './routes/data-requests.mts';
import { employerRoutes } from './routes/employers.mts';
import { memberApplicationRoutes } from './routes/member-applications.mts';
import { memberChangeRoutes } from './routes/member-changes.mts';
import { memberKycRoutes } from './routes/member-kyc.mts';
import { memberExitRoutes } from './routes/member-exits.mts';
import { memberImportRoutes } from './routes/member-imports.mts';
import { memberStatusRoutes } from './routes/member-status.mts';
import { memberRoutes } from './routes/members.mts';
import { marketHolidayRoutes } from './routes/market-holidays.mts';
import { failedJobRoutes } from './routes/failed-jobs.mts';
import { dataKeyRoutes } from './routes/data-keys.mts';
import { configurationChangeRoutes } from './routes/configuration-changes.mts';
import { approvalCountRoutes } from './routes/approval-counts.mts';
import { authRoutes } from './routes/auth.mts';
import { auditRoutes } from './routes/audit.mts';
import { branchRoutes } from './routes/branches.mts';
import { businessDateRoutes } from './routes/business-date.mts';
import { dayEndRoutes } from './routes/day-end.mts';
import { invitationRoutes } from './routes/invitations.mts';
import { membershipRoutes } from './routes/memberships.mts';
import { paymentFileProfileRoutes } from './routes/payment-file-profiles.mts';
import { settlementAccountRoutes } from './routes/settlement-accounts.mts';
import { cashTransferRoutes } from './routes/cash-transfers.mts';
import { treasuryTransferRoutes } from './routes/treasury-transfers.mts';
import { tellerApprovalRoutes } from './routes/teller-approvals.mts';
import { suspenseRoutes } from './routes/suspense.mts';
import { reconciliationRoutes } from './routes/reconciliation.mts';
import { checkOffRemittanceRoutes } from './routes/check-off-remittances.mts';
import { checkOffRoutes } from './routes/check-off.mts';
import { statementRoutes } from './routes/statements.mts';
import { paymentFileRoutes } from './routes/payment-files.mts';
import { payoutRoutes } from './routes/payouts.mts';
import { tellerPayoutRoutes } from './routes/teller-payouts.mts';
import { payoutAccountRoutes } from './routes/payout-accounts.mts';
import { paymentApprovalRoutes } from './routes/payment-approvals.mts';
import { undoRequestRoutes } from './routes/undo-requests.mts';
import { chequeRoutes } from './routes/cheques.mts';
import { receiptRoutes } from './routes/receipts.mts';
import { tillDayRoutes } from './routes/till-days.mts';
import { tillRoutes } from './routes/tills.mts';
import { platformRecordRoutes } from './routes/platform-records.mts';
import { packReferenceDataRoutes } from './routes/pack-reference-data.mts';
import { regulatoryPackRoutes } from './routes/regulatory-packs.mts';
import { regulatoryBindingRoutes } from './routes/regulatory-bindings.mts';
import { regulatoryProfileRoutes } from './routes/regulatory-profile.mts';
import { platformTenantRoutes } from './routes/platform-tenants.mts';
import { roleRoutes } from './routes/roles.mts';
import { platformSettingsRoutes, settingsRoutes, switchStateRoutes } from './routes/settings.mts';
import { switchRequestRoutes } from './routes/switch-requests.mts';
import { tenantReadRoutes } from './routes/tenant-reads.mts';
import { stateForToken } from './state.mts';

/** Each layer appends its route list here. */
const routes: Route[] = [
  ...authRoutes,
  ...platformTenantRoutes,
  ...regulatoryPackRoutes,
  ...packReferenceDataRoutes,
  ...regulatoryBindingRoutes,
  ...authorityLimitRoutes,
  ...bylawRoutes,
  ...depositProductRoutes,
  ...depositAccountRoutes,
  ...depositRequestRoutes,
  ...savingsTransferRoutes,
  ...depositTermRoutes,
  ...standingInstructionRoutes,
  ...depositBehindRoutes,
  ...depositInterestRoutes,
  ...unclaimedSavingsRoutes,
  ...depositLeavingRoutes,
  ...loanPolicyRoutes,
  ...loanInsiderRoutes,
  ...coreCapitalRoutes,
  ...loanProductRoutes,
  ...loanRoutes,
  ...loanApplicationRoutes,
  ...loanPayoutRoutes,
  ...loanOffsetRoutes,
  ...loanWaiverRoutes,
  ...savingsWithdrawalRoutes,
  ...shareProductRoutes,
  ...shareOpeningRoutes,
  ...depositOpeningRoutes,
  ...loanOpeningRoutes,
  ...shareAccountRoutes,
  ...sharePaymentRoutes,
  ...shareRequestRoutes,
  ...shareBuildupRoutes,
  ...dividendRoutes,
  ...messageTemplateRoutes,
  ...memberApplicationRoutes,
  ...memberChangeRoutes,
  ...memberKycRoutes,
  ...memberStatusRoutes,
  ...memberExitRoutes,
  ...memberImportRoutes,
  ...memberRoutes,
  ...employerRoutes,
  ...paymentFileProfileRoutes,
  ...settlementAccountRoutes,
  ...tillRoutes,
  ...receiptRoutes,
  ...chequeRoutes,
  ...tillDayRoutes,
  ...cashTransferRoutes,
  ...treasuryTransferRoutes,
  ...tellerApprovalRoutes,
  ...undoRequestRoutes,
  ...paymentApprovalRoutes,
  ...payoutAccountRoutes,
  ...payoutRoutes,
  ...tellerPayoutRoutes,
  ...paymentFileRoutes,
  ...checkOffRoutes,
  ...checkOffRemittanceRoutes,
  ...statementRoutes,
  ...reconciliationRoutes,
  ...suspenseRoutes,
  ...dataRequestRoutes,
  ...businessCalendarRoutes,
  ...marketHolidayRoutes,
  ...failedJobRoutes,
  ...dataKeyRoutes,
  ...configurationChangeRoutes,
  ...regulatoryProfileRoutes,
  ...tenantReadRoutes,
  ...auditRoutes,
  ...businessDateRoutes,
  ...dayEndRoutes,
  ...branchRoutes,
  ...settingsRoutes,
  ...switchStateRoutes,
  ...switchRequestRoutes,
  ...platformSettingsRoutes,
  ...roleRoutes,
  ...membershipRoutes,
  ...platformRecordRoutes,
  ...invitationRoutes,
  ...approvalCountRoutes,
  ...accountingRoutes,
];

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://fake-api.local');
  if (url.pathname === '/__health') {
    sendJson(res, 200, { status: 'ok' });
    return;
  }
  try {
    const authorization = req.headers.authorization;
    if (!authorization?.startsWith('Bearer ')) {
      throw problem(401, 'authentication_required', 'Authentication is required.');
    }
    const state = stateForToken(authorization.slice('Bearer '.length));
    const match = matchRoute(routes, req.method ?? 'GET', url.pathname);
    if (!match) {
      throw problem(404, 'resource_not_found', 'No route matches this request.');
    }
    await match.route.handler({
      req,
      res,
      params: match.params,
      query: url.searchParams,
      state,
      path: url.pathname,
    });
  } catch (error) {
    // The origin the request reached, as Spring builds the challenge's metadata URL from it.
    respondToError(res, url.pathname, error, `http://${req.headers.host ?? 'fake-api.local'}`);
  }
}

const port = Number(process.env.FAKE_API_PORT ?? '3199');
const server = createServer((req, res) => {
  // `handle` catches everything it can attribute to a route, but a rejection can still escape it
  // (e.g. the URL parse above, or a bug in `respondToError` itself) — left unhandled, that would
  // throw an unhandledRejection and kill the fake for the whole run, not just this one request.
  handle(req, res).catch((error: unknown) => {
    console.error(error);
    if (!res.headersSent) {
      res.writeHead(500);
    }
    res.end();
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`fake API listening on http://127.0.0.1:${String(port)}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
