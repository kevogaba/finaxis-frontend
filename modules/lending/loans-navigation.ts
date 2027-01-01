import AssignmentOutlined from '@mui/icons-material/AssignmentOutlined';
import BadgeOutlined from '@mui/icons-material/BadgeOutlined';
import CalculateOutlined from '@mui/icons-material/CalculateOutlined';
import CategoryOutlined from '@mui/icons-material/CategoryOutlined';
import EventBusyOutlined from '@mui/icons-material/EventBusyOutlined';
import FactCheckOutlined from '@mui/icons-material/FactCheckOutlined';
import RequestQuoteOutlined from '@mui/icons-material/RequestQuoteOutlined';
import RuleOutlined from '@mui/icons-material/RuleOutlined';
import type { WorkspaceNavigationItem } from '@/components/shell/navigation-items';
import { LOAN_APPROVAL_KINDS, LOAN_APPROVALS_PATH } from './approvals/loan-approval-rules';
import { LOANS_ANY_BRANCH_CODES } from './loans-permissions';

/** Loans navigation. */
export const loansNavigationItems: readonly WorkspaceNavigationItem[] = [
  {
    href: '/loans/applications',
    label: 'Applications',
    icon: AssignmentOutlined,
    requiresAny: LOANS_ANY_BRANCH_CODES,
    anyBranch: true,
  },
  {
    href: '/loans/accounts',
    label: 'Loans',
    icon: RequestQuoteOutlined,
    requiresAny: LOANS_ANY_BRANCH_CODES,
    anyBranch: true,
  },
  {
    href: '/loans/late',
    label: 'Late loans',
    icon: EventBusyOutlined,
    requiresAny: LOANS_ANY_BRANCH_CODES,
    anyBranch: true,
  },
  {
    href: LOAN_APPROVALS_PATH,
    label: 'Approvals',
    icon: FactCheckOutlined,
    requiresAny: Object.values(LOAN_APPROVAL_KINDS).map(({ code }) => code),
    anyBranch: true,
    // A waiver is decided here; its loan only lists it.
    ownPages: /^\/loans\/waivers(\/|$)/,
  },
  {
    href: '/loans/products',
    label: 'Products',
    icon: CategoryOutlined,
    requiresAny: ['loan_product.view'],
    tenantWide: true,
  },
  {
    href: '/loans/calculator',
    label: 'Calculator',
    icon: CalculateOutlined,
    requiresAny: ['loan_product.view'],
    tenantWide: true,
  },
  {
    href: '/loans/approval-rules',
    label: 'Approval rules',
    icon: RuleOutlined,
    requiresAny: ['loan_policy.view'],
    tenantWide: true,
  },
  {
    // Two tabs of one page. Somebody who reads only the second is sent on to it.
    href: '/loans/insiders',
    label: 'Insiders and capital',
    icon: BadgeOutlined,
    requiresAny: ['loan_insider.view', 'core_capital.view'],
    tenantWide: true,
    ownPages: /^\/loans\/core-capital(\/|$)/,
  },
];
