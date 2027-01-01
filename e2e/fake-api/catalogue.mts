type Kind = 'VIEW' | 'MUTATION' | 'CONTEXT';
type GrantScope = 'TENANT' | 'PLATFORM';

/**
 * The platform's 95 permission codes at `2e6453a`, plus `config_change.view` (V60, #504), `regulatory_pack.view` (V59, #503), the pack lifecycle's `regulatory_pack.propose` and `.approve` (V59 block, #509),
 * `regulatory_policy.view` (V65, #512), the three `authority_limit.*` codes (V63, #508) and the three
 * tenant `business_calendar.*` codes and the platform's `market_holiday.manage` (V62, #507; the fake
 * serves its platform holiday routes, `routes/market-holidays.mts`), and V61's `tenant_data_key.view` and `.rotate` (#505; the fake serves `routes/data-keys.mts`): with V56's two `balance_watch_threshold` codes and the eight of V69 to V71 (account mapping, inter-branch and opening balances), 121 codes, one per line: code, `kind`, `grant_scope`, risk, module, the views
 * `permission_view_requirement` pairs with a MUTATION (comma-separated, `-` for none), then the
 * name. Names, modules and risks come from V2, V5, V19, V32-V34, V39, V41 and V45, V53 and V54,
 * and V59 and V65 for the last two lines; kinds, scopes and pairs from V22 and those later files. V21 made
 * `branch.activate` DEPRECATED, so 96 of the 97 are ACTIVE. The fake keeps its own copy, so
 * `e2e/fake-api-roles.spec.ts` can pin `auth/permission-views.ts` against it. The platform's later
 * regulatory codes (V60-V64) are not copied; V65's two binding mutations are, for the platform's binding routes (#513).
 */
const CATALOGUE = `
tenant.create                  MUTATION PLATFORM HIGH     tenant     tenant.view               Create organisation
tenant.submit_for_approval     MUTATION PLATFORM HIGH     tenant     tenant.view               Submit organisation for approval
tenant.approve                 MUTATION PLATFORM CRITICAL tenant     tenant.view               Approve organisation
tenant.activate                MUTATION PLATFORM CRITICAL tenant     tenant.view               Activate organisation
tenant.suspend                 MUTATION PLATFORM CRITICAL tenant     tenant.view               Suspend organisation
tenant.deprovision             MUTATION PLATFORM CRITICAL tenant     tenant.view               Deprovision organisation
tenant.view                    VIEW     TENANT   MEDIUM   tenant     -                         View organisation
tenant.update_draft            MUTATION PLATFORM HIGH     tenant     tenant.view               Update organisation draft
tenant.reject                  MUTATION PLATFORM HIGH     tenant     tenant.view               Reject organisation draft
tenant.reactivate              MUTATION PLATFORM CRITICAL tenant     tenant.view               Reactivate organisation
tenant.bootstrap_retry         MUTATION PLATFORM HIGH     tenant     tenant.view               Retry administrator bootstrap
branch.create                  MUTATION TENANT   HIGH     branch     branch.view               Create branch
branch.approve                 MUTATION TENANT   HIGH     branch     branch.view               Approve branch
branch.activate                MUTATION TENANT   HIGH     branch     branch.view               Activate branch
branch.suspend                 MUTATION TENANT   HIGH     branch     branch.view               Suspend branch
branch.close                   MUTATION TENANT   HIGH     branch     branch.view               Close branch
branch.view                    VIEW     TENANT   LOW      branch     -                         View branch
branch.reactivate              MUTATION TENANT   HIGH     branch     branch.view               Reactivate branch
user.invite                    MUTATION TENANT   HIGH     iam        membership.view,user.view Invite user
user.approve                   MUTATION TENANT   HIGH     iam        membership.view           Approve user
user.activate                  MUTATION PLATFORM HIGH     iam        user.view                 Activate user
user.suspend                   MUTATION PLATFORM HIGH     iam        user.view                 Suspend user
user.deactivate                MUTATION PLATFORM HIGH     iam        user.view                 Deactivate user
user.assign_branch             MUTATION TENANT   HIGH     iam        branch_assignment.view    Assign user branch
user.assign_role               MUTATION TENANT   HIGH     iam        role_assignment.view      Assign user role
user.revoke_branch             MUTATION TENANT   HIGH     iam        branch_assignment.view    Revoke branch assignment
user.revoke_role               MUTATION TENANT   HIGH     iam        role_assignment.view      Revoke role assignment
user.view                      VIEW     TENANT   LOW      iam        -                         View users
role.create                    MUTATION TENANT   HIGH     iam        role.view                 Create role
role.update                    MUTATION TENANT   HIGH     iam        role.view                 Update role
role.activate                  MUTATION TENANT   HIGH     iam        role.view                 Activate role
role.deactivate                MUTATION TENANT   HIGH     iam        role.view                 Deactivate role
role.assign_permission         MUTATION TENANT   CRITICAL iam        role.view                 Assign permission to role
role.remove_permission         MUTATION TENANT   CRITICAL iam        role.view                 Remove role permission
role.view                      VIEW     TENANT   LOW      iam        -                         View roles
membership.view                VIEW     TENANT   LOW      iam        -                         View memberships
membership.suspend             MUTATION TENANT   HIGH     iam        membership.view           Suspend membership
membership.reactivate          MUTATION TENANT   HIGH     iam        membership.view           Reactivate membership
membership.revoke              MUTATION TENANT   HIGH     iam        membership.view           Revoke membership
iam.profile.read               VIEW     TENANT   LOW      iam        -                         View own profile
auth.select_organisation       CONTEXT  TENANT   LOW      iam        -                         Select organisation
auth.select_branch             CONTEXT  TENANT   LOW      iam        -                         Select branch
branch_assignment.view         VIEW     TENANT   LOW      iam        -                         View branch assignments
role_assignment.view           VIEW     TENANT   LOW      iam        -                         View role assignments
permission.view                VIEW     TENANT   LOW      iam        -                         View permissions
audit.view                     VIEW     TENANT   MEDIUM   audit      -                         View audit log
settings.view                  VIEW     TENANT   LOW      settings   -                         View settings
settings.update                MUTATION TENANT   HIGH     settings   settings.view             Update settings
tenant_setting.manage_platform CONTEXT  PLATFORM HIGH     settings   -                         Manage platform-only settings
business_date.view             VIEW     TENANT   LOW      settings   -                         View business date
business_date.advance          MUTATION TENANT   CRITICAL settings   business_date.view        Advance business date
business_date.reopen           MUTATION TENANT   CRITICAL settings   business_date.view        Reopen business date
cob.start                      MUTATION TENANT   HIGH     settings   business_date.view        Start close of business
cob.complete                   MUTATION TENANT   HIGH     settings   business_date.view        Complete close of business
business_date.override         MUTATION TENANT   HIGH     settings   business_date.view        Authorise ending an unsettled day
branch.update                  MUTATION TENANT   HIGH     branch     branch.view               Update branch
user.update                    MUTATION PLATFORM HIGH     iam        user.view                 Update user profile
membership.update              MUTATION TENANT   HIGH     iam        membership.view           Update membership
role.archive                   MUTATION TENANT   HIGH     iam        role.view                 Archive role
audit.export                   MUTATION TENANT   HIGH     audit      audit.view                Export audit events
user.assign_self               MUTATION TENANT   HIGH     iam        user.view                 Assign access to oneself
gl_account.view                VIEW     TENANT   LOW      accounting -                         View chart of accounts
gl_account.create              MUTATION TENANT   MEDIUM   accounting gl_account.view           Create GL account
gl_account.update              MUTATION TENANT   MEDIUM   accounting gl_account.view           Update GL account
gl_account.submit              MUTATION TENANT   MEDIUM   accounting gl_account.view           Submit GL account for approval
gl_account.approve             MUTATION TENANT   HIGH     accounting gl_account.view           Approve GL account
gl_account.deactivate          MUTATION TENANT   HIGH     accounting gl_account.view           Deactivate GL account
fiscal_period.view             VIEW     TENANT   LOW      accounting -                         View fiscal periods
fiscal_period.open             MUTATION TENANT   HIGH     accounting fiscal_period.view        Open fiscal period
fiscal_period.close            MUTATION TENANT   CRITICAL accounting fiscal_period.view        Close fiscal period
fiscal_period.reopen           MUTATION TENANT   CRITICAL accounting fiscal_period.view        Reopen fiscal period
journal.view                   VIEW     TENANT   LOW      accounting -                         View journals
journal.create_manual          MUTATION TENANT   HIGH     accounting journal.view              Create manual journal
journal.submit                 MUTATION TENANT   MEDIUM   accounting journal.view              Submit journal for approval
journal.approve                MUTATION TENANT   CRITICAL accounting journal.view              Approve and post journal
journal.reverse                MUTATION TENANT   CRITICAL accounting journal.view              Reverse journal
journal.post_prior_period      MUTATION TENANT   CRITICAL accounting journal.view              Post into a prior period
posting_rule.view              VIEW     TENANT   LOW      accounting -                         View posting rules
posting_rule.create            MUTATION TENANT   HIGH     accounting posting_rule.view         Create posting rule
posting_rule.update            MUTATION TENANT   HIGH     accounting posting_rule.view         Create posting-rule version
posting_rule.submit            MUTATION TENANT   MEDIUM   accounting posting_rule.view         Submit posting rule for approval
posting_rule.approve           MUTATION TENANT   CRITICAL accounting posting_rule.view         Approve and activate posting rule
reconciliation.view            VIEW     TENANT   LOW      accounting -                         View reconciliations
reconciliation.run             MUTATION TENANT   MEDIUM   accounting reconciliation.view       Run reconciliation
reconciliation.resolve         MUTATION TENANT   CRITICAL accounting reconciliation.view       Resolve reconciliation
accounting_report.view         VIEW     TENANT   LOW      accounting -                         View accounting reports
accounting_report.export       MUTATION TENANT   MEDIUM   accounting accounting_report.view    Export accounting reports
fiscal_period.lock             MUTATION TENANT   HIGH     accounting fiscal_period.view        Lock fiscal period
accounting_draft.cancel        MUTATION TENANT   HIGH     accounting gl_account.view,journal.view Cancel stranded accounting draft
exchange_rate.view             VIEW     TENANT   LOW      accounting -                         View exchange rates
exchange_rate.propose          MUTATION TENANT   MEDIUM   accounting exchange_rate.view        Propose exchange rate
exchange_rate.approve          MUTATION TENANT   HIGH     accounting exchange_rate.view        Approve exchange rate
exchange_rate_tolerance.propose MUTATION TENANT  HIGH     accounting exchange_rate.view        Propose exchange rate tolerance
exchange_rate_tolerance.approve MUTATION TENANT  HIGH     accounting exchange_rate.view        Approve exchange rate tolerance
fx_revaluation.view            VIEW     TENANT   LOW      accounting -                         View FX revaluation
fx_revaluation.run             MUTATION TENANT   MEDIUM   accounting fx_revaluation.view,gl_account.view,journal.view Run FX revaluation
balance_watch_threshold.propose MUTATION TENANT   MEDIUM   accounting gl_account.view           Propose a balance watch threshold
balance_watch_threshold.approve MUTATION TENANT   MEDIUM   accounting gl_account.view           Approve a balance watch threshold
regulatory_pack.view           VIEW     PLATFORM LOW      regulatory -                         View regulatory packs
regulatory_policy.view         VIEW     TENANT   LOW      regulatory -                         View the regulatory profile
authority_limit.view           VIEW     TENANT   LOW      iam        -                         View authority limits
authority_limit.propose        MUTATION TENANT   HIGH     iam        authority_limit.view      Propose authority limits
authority_limit.approve        MUTATION TENANT   HIGH     iam        authority_limit.view      Approve authority limits
business_calendar.view         VIEW     TENANT   LOW      lifecycle  -                         View the business calendar
business_calendar.propose      MUTATION TENANT   MEDIUM   lifecycle  business_calendar.view    Propose business closures
business_calendar.approve      MUTATION TENANT   MEDIUM   lifecycle  business_calendar.view    Approve business closures
market_holiday.manage          MUTATION PLATFORM MEDIUM   lifecycle  business_calendar.view    Manage market public holidays
config_change.view             VIEW     TENANT   MEDIUM   audit      -                         View configuration changes
regulatory_binding.request MUTATION PLATFORM HIGH   regulatory regulatory_pack.view    Request regulatory binding
regulatory_binding.approve MUTATION PLATFORM HIGH   regulatory regulatory_pack.view    Approve regulatory binding
regulatory_pack.propose MUTATION PLATFORM HIGH   regulatory regulatory_pack.view    Propose regulatory pack version
regulatory_pack.approve MUTATION PLATFORM HIGH   regulatory regulatory_pack.view    Approve regulatory pack version
tenant_data_key.view VIEW     PLATFORM LOW      regulatory -                         View tenant data keys
tenant_data_key.rotate MUTATION PLATFORM CRITICAL regulatory tenant_data_key.view    Rotate tenant data key
account_mapping.view VIEW     TENANT   LOW      accounting -                         View account mapping sets
account_mapping.propose MUTATION TENANT   MEDIUM   accounting account_mapping.view,gl_account.view Propose an account mapping set
account_mapping.approve MUTATION TENANT   HIGH     accounting account_mapping.view,gl_account.view Approve an account mapping set
journal.post_inter_branch MUTATION TENANT   MEDIUM   accounting journal.view              Post a journal in another branch
opening_balance.view VIEW     TENANT   LOW      accounting -                         View opening balances
opening_balance.prepare MUTATION TENANT   MEDIUM   accounting gl_account.view,opening_balance.view Prepare opening balances
opening_balance.approve MUTATION TENANT   HIGH     accounting journal.view,opening_balance.view Approve opening balances
opening_balance.reverse MUTATION TENANT   HIGH     accounting journal.view,opening_balance.view Reverse opening balances
chart_template.adopt MUTATION TENANT   MEDIUM   accounting gl_account.view           Request a chart template
chart_template.approve MUTATION TENANT   HIGH     accounting gl_account.view           Approve a chart template
appropriation.view VIEW     TENANT   LOW      accounting -                         View surplus appropriations
appropriation.prepare MUTATION TENANT   MEDIUM   accounting appropriation.view,gl_account.view Prepare a surplus appropriation
appropriation.approve MUTATION TENANT   HIGH     accounting appropriation.view,journal.view Approve a surplus appropriation
member.view VIEW     TENANT   LOW      member     -                         View members
member.capture MUTATION TENANT   MEDIUM   member     member.view               Capture members
member.approve MUTATION TENANT   HIGH     member     member.view               Approve members
bylaw.view VIEW     TENANT   LOW      member     -                         View by-laws
bylaw.propose MUTATION TENANT   HIGH     member     bylaw.view                Propose by-laws
bylaw.approve MUTATION TENANT   HIGH     member     bylaw.view                Approve by-laws
background_job.view VIEW     PLATFORM LOW      lifecycle  -                         View failed jobs
background_job.rerun MUTATION PLATFORM HIGH     lifecycle  background_job.view       Run failed jobs again
notification_template.view VIEW TENANT LOW      member     -                         View message templates
notification_template.manage MUTATION TENANT HIGH member   notification_template.view Manage message templates
member_identity.verify MUTATION TENANT MEDIUM   member     member.view               Verify member identity
employer.view VIEW     TENANT   LOW      member     -                         View employers
employer.manage MUTATION TENANT MEDIUM   member     employer.view             Manage employers
employer.approve MUTATION TENANT HIGH    member     employer.view             Approve employers
member_consent.record MUTATION TENANT MEDIUM member member.view               Record member consent
data_subject_request.view VIEW TENANT LOW member    -                         View data-subject requests
data_subject_request.manage MUTATION TENANT HIGH member data_subject_request.view Manage data-subject requests
data_subject_request.approve MUTATION TENANT HIGH member data_subject_request.view Approve an erasure
member_document.view VIEW TENANT MEDIUM  member     -                         View member documents
member_change.approve MUTATION TENANT HIGH member   member.view               Decide member changes
notification_default_template.manage MUTATION PLATFORM HIGH member notification_template.view Change default message templates
maker_checker_switch.disable MUTATION TENANT HIGH lifecycle settings.view         Turn maker-checker off
member_status.change MUTATION TENANT MEDIUM member member.view                Change member status
member_status.approve MUTATION TENANT HIGH member  member.view                Decide member status changes
member_exit.approve MUTATION TENANT HIGH member    member.view                Complete member exits
member.import MUTATION TENANT HIGH member          member.view                Import legacy members
member.import_approve MUTATION TENANT HIGH member  member.view                Decide member imports
share_product.view VIEW TENANT  LOW      shares     -                         View share products
share_product.propose MUTATION TENANT MEDIUM shares share_product.view        Propose share products
share_product.approve MUTATION TENANT HIGH shares   share_product.view        Approve share products
share_account.view VIEW TENANT  LOW      shares     -                         View share accounts
share_movement.post MUTATION TENANT HIGH shares     share_account.view        Post share movements
share_movement.reverse MUTATION TENANT HIGH shares  share_account.view        Reverse share movements
share_transfer.request MUTATION TENANT MEDIUM shares share_account.view       Request share transfers
share_transfer.approve MUTATION TENANT HIGH shares  share_account.view        Approve share transfers
share_offset.request MUTATION TENANT HIGH shares    share_account.view        Request share offsets
share_offset.approve MUTATION TENANT HIGH shares    share_account.view        Approve share offsets
dividend.view VIEW     TENANT   LOW      shares     -                         View dividends
dividend.prepare MUTATION TENANT MEDIUM  shares     dividend.view             Prepare dividends
dividend.approve MUTATION TENANT HIGH    shares     dividend.view             Approve dividends
settlement_account.view VIEW TENANT LOW  payments   -                         View settlement accounts
settlement_account.propose MUTATION TENANT MEDIUM payments settlement_account.view Propose settlement accounts
settlement_account.approve MUTATION TENANT HIGH payments settlement_account.view Approve settlement accounts
file_profile.manage MUTATION TENANT MEDIUM payments settlement_account.view   Manage file profiles
till.view VIEW         TENANT   LOW      payments   -                         View tills
till.manage MUTATION   TENANT   MEDIUM   payments   till.view                 Manage tills
till_session.operate MUTATION TENANT MEDIUM payments till.view                Operate a till
till_session.supervise MUTATION TENANT HIGH payments till.view                Supervise till sessions
cash_transfer.request MUTATION TENANT MEDIUM payments till.view               Request cash transfers
cash_transfer.approve MUTATION TENANT HIGH payments till.view                 Approve cash transfers
teller_transaction.approve MUTATION TENANT HIGH payments till.view            Approve cash above a teller's limit
suspense.resolve MUTATION TENANT MEDIUM payments   receipt.view              Say whose suspense money is
suspense.approve MUTATION TENANT HIGH   payments   receipt.view              Approve suspense resolutions
checkoff.view VIEW     TENANT   LOW      payments   -                         View check-off
checkoff.prepare MUTATION TENANT MEDIUM  payments   checkoff.view             Prepare check-off
checkoff.approve MUTATION TENANT HIGH    payments   checkoff.view             Approve check-off shortfalls
statement.view VIEW    TENANT   MEDIUM   payments   -                         View statements
statement.import MUTATION TENANT MEDIUM  payments   statement.view            Import statements
reconciliation_exception.resolve MUTATION TENANT HIGH payments statement.view Resolve reconciliation exceptions
day_end.carry_forward MUTATION TENANT MEDIUM payments statement.view        Carry items past the end of the day
payout.view VIEW       TENANT   LOW      payments   -                         View payouts
payout.prepare MUTATION TENANT  MEDIUM   payments   payout.view               Prepare payouts
payout.approve MUTATION TENANT  HIGH     payments   payout.view               Approve payouts
member_payout_account.propose MUTATION TENANT MEDIUM payments member.view,payout.view Propose payout details
member_payout_account.approve MUTATION TENANT HIGH payments member.view,payout.view Approve payout details
receipt.view VIEW      TENANT   LOW      payments   -                         View receipts
receipt.record MUTATION TENANT  MEDIUM   payments   receipt.view              Record receipts
receipt.request_reversal MUTATION TENANT MEDIUM payments receipt.view          Request receipt reversals
receipt.approve_reversal MUTATION TENANT HIGH payments receipt.view            Approve receipt reversals
bosa_product.view VIEW TENANT LOW deposits - View BOSA deposit products
bosa_product.propose MUTATION TENANT MEDIUM deposits bosa_product.view Propose BOSA deposit products
bosa_product.approve MUTATION TENANT HIGH deposits bosa_product.view Approve BOSA deposit products
savings_product.view VIEW TENANT LOW deposits - View savings products
savings_product.propose MUTATION TENANT MEDIUM deposits savings_product.view Propose savings products
savings_product.approve MUTATION TENANT HIGH deposits savings_product.view Approve savings products
bosa_deposit.view VIEW TENANT LOW deposits - View BOSA deposit accounts
bosa_deposit.maintain MUTATION TENANT MEDIUM deposits bosa_deposit.view,member.view Maintain BOSA deposit accounts
bosa_deposit.approve MUTATION TENANT HIGH deposits bosa_deposit.view Approve BOSA account requests
savings.view VIEW TENANT LOW deposits - View savings accounts
savings.maintain MUTATION TENANT MEDIUM deposits member.view,savings.view Maintain savings accounts
savings.approve MUTATION TENANT HIGH deposits savings.view Approve savings account requests
savings.transfer MUTATION TENANT HIGH deposits savings.view Transfer savings
bosa_interest.prepare MUTATION TENANT MEDIUM deposits bosa_deposit.view Declare BOSA interest
bosa_interest.approve MUTATION TENANT HIGH deposits bosa_deposit.view Approve BOSA interest
savings.withdraw MUTATION TENANT HIGH deposits savings.view Withdraw savings
unclaimed_asset.manage MUTATION TENANT MEDIUM deposits savings.view Manage unclaimed savings
unclaimed_asset.approve MUTATION TENANT HIGH deposits savings.view Approve the end of unclaimed savings
bosa_deposit.offset MUTATION TENANT HIGH deposits bosa_deposit.view Set member deposits off against a loan
savings.offset MUTATION TENANT HIGH deposits savings.view Set savings off against a loan
loan_policy.view VIEW TENANT LOW lending - View loan approval policies
loan_policy.propose MUTATION TENANT MEDIUM lending loan_policy.view Propose loan approval policies
loan_policy.approve MUTATION TENANT HIGH lending loan_policy.view Approve loan approval policies
loan_insider.view VIEW TENANT MEDIUM lending - View the insider register
loan_insider.propose MUTATION TENANT MEDIUM lending loan_insider.view,member.view Propose insiders
loan_insider.approve MUTATION TENANT HIGH lending loan_insider.view Approve insiders
core_capital.view VIEW TENANT LOW lending - View core capital
core_capital.propose MUTATION TENANT MEDIUM lending core_capital.view Propose core capital
core_capital.approve MUTATION TENANT HIGH lending core_capital.view Approve core capital
loan.view VIEW TENANT LOW lending - View loans
loan_finances.view VIEW TENANT MEDIUM lending - View the finances of loan applicants
loan.appraise MUTATION TENANT MEDIUM lending loan.view,loan_finances.view Appraise loan applications
loan.recommend MUTATION TENANT MEDIUM lending loan.view Recommend loan applications
loan.approve MUTATION TENANT HIGH lending loan.view Approve loan applications
loan.committee_approve MUTATION TENANT HIGH lending loan.view Decide loans as a committee member
loan.board_approve MUTATION TENANT HIGH lending loan.view Decide loans as a board member
loan.disburse MUTATION TENANT HIGH lending loan.view Pay loans out
loan_product.view VIEW TENANT LOW lending - View loan products
loan_product.propose MUTATION TENANT MEDIUM lending loan_product.view Propose loan products
loan_product.approve MUTATION TENANT HIGH lending loan_product.view Approve loan products
loan_application.capture MUTATION TENANT MEDIUM lending loan.view,member.view Capture loan applications
loan.offset MUTATION TENANT HIGH lending loan.view Pay a loan from the member's deposits or shares
loan_waiver.request MUTATION TENANT MEDIUM lending loan.view Ask to waive part of a loan
loan_waiver.approve MUTATION TENANT HIGH lending loan.view Decide on a waiver of part of a loan
`;

export interface CatalogueEntry {
  id: string;
  code: string;
  name: string;
  module: string;
  risk: string;
  status: 'ACTIVE' | 'DEPRECATED';
  kind: Kind;
  grantScope: GrantScope;
  /** Sorted, like the platform's `required_view_permissions`; empty for a VIEW or CONTEXT. */
  requiredViews: readonly string[];
}

// Layer 09 seed ids (lane rules §5), numbered from …0100 so they never meet the scenario counter.
export const PERMISSIONS: readonly CatalogueEntry[] = CATALOGUE.trim()
  .split('\n')
  .map((line, index) => {
    const [code = '', kind, grantScope, risk = '', module = '', views = '-', ...name] =
      line.split(/\s+/);
    return {
      id: `09000000-0000-4000-8000-${(0x100 + index).toString(16).padStart(12, '0')}`,
      code,
      name: name.join(' '),
      module,
      risk,
      status: code === 'branch.activate' ? 'DEPRECATED' : 'ACTIVE',
      kind: kind as Kind,
      grantScope: grantScope as GrantScope,
      requiredViews: views === '-' ? [] : views.split(',').sort(),
    };
  });

const BY_CODE = new Map(PERMISSIONS.map((entry) => [entry.code, entry]));

export function catalogueEntry(code: string): CatalogueEntry | undefined {
  return BY_CODE.get(code);
}

/** The views `permission_view_requirement` pairs with `code`; none for an unknown code. */
export function viewsRequiredBy(code: string): readonly string[] {
  return BY_CODE.get(code)?.requiredViews ?? [];
}

/** Runtime honours only ACTIVE codes (V21): a DEPRECATED grant confers nothing. A code outside the
 * catalogue (a spec's synthetic one) counts as ACTIVE. */
export function isActivePermission(code: string): boolean {
  return (BY_CODE.get(code)?.status ?? 'ACTIVE') === 'ACTIVE';
}
