import AccountBalanceOutlined from '@mui/icons-material/AccountBalanceOutlined';
import BadgeOutlined from '@mui/icons-material/BadgeOutlined';
import CountertopsOutlined from '@mui/icons-material/CountertopsOutlined';
import FactCheckOutlined from '@mui/icons-material/FactCheckOutlined';
import PointOfSaleOutlined from '@mui/icons-material/PointOfSaleOutlined';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import RequestQuoteOutlined from '@mui/icons-material/RequestQuoteOutlined';
import type { WorkspaceNavigationItem } from '@/components/shell/navigation-items';
import {
  CHECKOFF_VIEW,
  PAYMENT_APPROVE_CODES,
  PAYOUT_VIEW,
  RECEIPT_VIEW,
  SETTLEMENT_ACCOUNT_VIEW,
  STATEMENT_VIEW,
  TILL_SESSION_OPERATE,
  TILL_VIEW,
} from './payments-permissions';

/** Payments navigation. */
export const paymentsNavigationItems: readonly WorkspaceNavigationItem[] = [
  {
    href: '/payments/till',
    label: 'My till',
    icon: CountertopsOutlined,
    requiresAny: [TILL_SESSION_OPERATE],
    anyBranch: true,
  },
  {
    href: '/payments/approvals',
    label: 'Approvals',
    icon: FactCheckOutlined,
    requiresAny: PAYMENT_APPROVE_CODES,
    anyBranch: true,
  },
  {
    href: '/payments/receipts',
    label: 'Receipts',
    icon: ReceiptLongOutlined,
    requiresAny: [RECEIPT_VIEW],
    anyBranch: true,
    // The page's other tabs, with their records.
    ownPages: /^\/payments\/(cheques|unidentified|undo-requests)(\/|$)/,
  },
  {
    href: '/payments/payouts',
    label: 'Paying members',
    icon: PaymentsOutlined,
    requiresAny: [PAYOUT_VIEW],
    anyBranch: true,
    // The page's other tabs, with their records.
    ownPages: /^\/payments\/(payment-files|cheques-written|payout-accounts)(\/|$)/,
  },
  {
    href: '/payments/tills',
    label: 'Tills and cash',
    icon: PointOfSaleOutlined,
    requiresAny: [TILL_VIEW],
    anyBranch: true,
    // The page's other tabs, with their records.
    ownPages: /^\/payments\/(cash-transfers|bank-movements|teller-approvals)(\/|$)/,
  },
  {
    href: '/payments/check-off',
    label: 'Check-off',
    icon: BadgeOutlined,
    requiresAny: [CHECKOFF_VIEW],
    tenantWide: true,
  },
  {
    href: '/payments/statements',
    label: 'Statements',
    icon: RequestQuoteOutlined,
    requiresAny: [STATEMENT_VIEW],
    tenantWide: true,
    // The page's other tabs, with their records.
    ownPages: /^\/payments\/(differences|carried-forward)(\/|$)/,
  },
  {
    href: '/payments/accounts',
    label: 'Accounts and layouts',
    icon: AccountBalanceOutlined,
    requiresAny: [SETTLEMENT_ACCOUNT_VIEW],
    tenantWide: true,
    // The page's other tab, with its records.
    ownPages: /^\/payments\/file-layouts(\/|$)/,
  },
];
