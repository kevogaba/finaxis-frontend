import type { ElementType } from 'react';
import AccountBalanceOutlined from '@mui/icons-material/AccountBalanceOutlined';
import RequestQuoteOutlined from '@mui/icons-material/RequestQuoteOutlined';
import SavingsOutlined from '@mui/icons-material/SavingsOutlined';
import DonutLargeOutlined from '@mui/icons-material/DonutLargeOutlined';
import GroupsOutlined from '@mui/icons-material/GroupsOutlined';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import SettingsOutlined from '@mui/icons-material/SettingsOutlined';
import type { PermissionHolder } from '@/auth/permissions';
import {
  visibleNavigationItems,
  type WorkspaceNavigationItem,
} from '@/components/shell/navigation-items';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { accountingNavigationItems } from '@/modules/accounting/accounting-navigation';
import { holdsAccountingAccess } from '@/modules/accounting/accounting-permissions';
import { administrationModule } from '@/modules/administration/administration-module';
import { administrationNavigationItems } from '@/modules/administration/administration-navigation';
import { depositsWorkspace } from '@/modules/deposits/deposits-module';
import { depositsNavigationItems } from '@/modules/deposits/deposits-navigation';
import { depositsLanding, holdsDepositsAccess } from '@/modules/deposits/deposits-permissions';
import { membersLanding } from '@/modules/members/members-landing';
import { loansWorkspace } from '@/modules/lending/loans-module';
import { loansNavigationItems } from '@/modules/lending/loans-navigation';
import { holdsLoansAccess, loansLanding } from '@/modules/lending/loans-permissions';
import { membersWorkspace } from '@/modules/members/members-module';
import { membersNavigationItems } from '@/modules/members/members-navigation';
import { holdsMembersAccess } from '@/modules/members/members-permissions';
import { paymentsWorkspace } from '@/modules/payments/payments-module';
import { paymentsNavigationItems } from '@/modules/payments/payments-navigation';
import { holdsPaymentsAccess, paymentsLanding } from '@/modules/payments/payments-permissions';
import { sharesWorkspace } from '@/modules/shares/shares-module';
import { sharesNavigationItems } from '@/modules/shares/shares-navigation';
import { holdsSharesAccess, sharesLanding } from '@/modules/shares/shares-permissions';

export type TenantModuleId =
  'members' | 'shares' | 'deposits' | 'loans' | 'payments' | 'accounting' | 'administration';

interface TenantModule {
  id: TenantModuleId;
  name: string;
  /** The card's line when nothing waits, and the switcher tile's. */
  description: string;
  icon: ElementType;
  /** Where the switcher opens it; the module sends a holder on to a page they can read. */
  root: string;
  navigation: readonly WorkspaceNavigationItem[];
  /** The addresses offered first as quick links, in order. */
  preferred: readonly string[];
  /** Whether the holder can open a page of it: the switcher's rule. */
  opens: (holder: PermissionHolder) => boolean;
  /** Its first page, for a holder it opens for. */
  landing: (holder: PermissionHolder) => string;
}

/** An overview says nothing the card does not, so it is no quick link and no reason for a card. */
function openPages(
  navigation: readonly WorkspaceNavigationItem[],
  holder: PermissionHolder,
): WorkspaceNavigationItem[] {
  return visibleNavigationItems(navigation, holder).filter(({ requiresAny }) => requiresAny);
}

/**
 * Every module inside a society, in the order Home and the module switcher show them. A new module is
 * added here, and in the shell's `NAVIGATION` and `resolveWorkspace`.
 */
export const TENANT_MODULES: readonly TenantModule[] = [
  {
    ...membersWorkspace,
    description: 'The register and applications',
    icon: GroupsOutlined,
    root: '/members',
    navigation: membersNavigationItems,
    preferred: ['/members', '/members/applications', '/members/changes', '/members/find'],
    opens: holdsMembersAccess,
    landing: membersLanding,
  },
  {
    ...sharesWorkspace,
    description: 'Share accounts, dividends and products',
    icon: DonutLargeOutlined,
    root: '/shares',
    navigation: sharesNavigationItems,
    preferred: [
      '/shares/accounts',
      '/shares/requests',
      '/shares/behind',
      '/shares/dividends',
      '/shares/products',
    ],
    opens: holdsSharesAccess,
    landing: sharesLanding,
  },
  {
    ...depositsWorkspace,
    description: 'Member deposits, savings and products',
    icon: SavingsOutlined,
    root: '/deposits',
    navigation: depositsNavigationItems,
    preferred: ['/deposits/accounts', '/deposits/products'],
    opens: holdsDepositsAccess,
    landing: depositsLanding,
  },
  {
    ...loansWorkspace,
    description: 'Loan products and their rules',
    icon: RequestQuoteOutlined,
    root: '/loans',
    navigation: loansNavigationItems,
    preferred: ['/loans/products'],
    opens: holdsLoansAccess,
    landing: loansLanding,
  },
  {
    ...paymentsWorkspace,
    description: 'Tills, bank accounts and floats',
    icon: PaymentsOutlined,
    root: '/payments',
    navigation: paymentsNavigationItems,
    preferred: ['/payments/till', '/payments/tills', '/payments/accounts'],
    opens: holdsPaymentsAccess,
    landing: paymentsLanding,
  },
  {
    ...accountingWorkspace,
    description: 'Ledger and reports',
    icon: AccountBalanceOutlined,
    root: '/accounting',
    navigation: accountingNavigationItems,
    preferred: [
      '/accounting/manual-journals',
      '/accounting/journals',
      '/accounting/reports',
      '/accounting/approvals',
    ],
    opens: holdsAccountingAccess,
    landing: () => '/accounting',
  },
  {
    ...administrationModule,
    description: 'Institution controls',
    icon: SettingsOutlined,
    root: '/admin',
    navigation: administrationNavigationItems,
    preferred: ['/admin/users', '/admin/branches', '/admin/roles', '/admin/settings'],
    opens: (holder) => openPages(administrationNavigationItems, holder).length > 0,
    landing: () => '/admin',
  },
];

/** Background information for most staff, so on their own these pages do not make an administrator. */
const BACKGROUND_PAGES: readonly string[] = [
  '/admin/branches',
  '/admin/business-date',
  '/admin/business-calendar',
];

/** The modules the switcher offers. Server-side: the client-safe holder lacks its BRANCH grants. */
export function openableModules(holder: PermissionHolder): TenantModuleId[] {
  return TENANT_MODULES.filter(({ opens }) => opens(holder)).map(({ id }) => id);
}

export interface HomeModule {
  id: TenantModuleId;
  name: string;
  description: string;
  href: string;
  links: readonly { href: string; label: string }[];
  /** Set when there are more pages than `links` lists. */
  pageCount?: number;
}

const MAX_LINKS = 5;

/** At most five links. With more pages, four, and the card adds the way to all of them. */
function quickLinks(
  { navigation, preferred }: TenantModule,
  holder: PermissionHolder,
): Pick<HomeModule, 'links' | 'pageCount'> {
  const pages = openPages(navigation, holder);
  const rank = ({ href }: WorkspaceNavigationItem) =>
    preferred.includes(href) ? preferred.indexOf(href) : preferred.length;
  const links = pages
    .toSorted((a, b) => rank(a) - rank(b))
    .map(({ href, label }) => ({ href, label }));
  return links.length > MAX_LINKS
    ? { links: links.slice(0, MAX_LINKS - 1), pageCount: links.length }
    : { links };
}

/**
 * The cards on Home. Administration earns one only with a page beyond `BACKGROUND_PAGES`, or when the
 * holder has no other module: nobody with a page to open is told they have no permissions.
 * Server-side, like `openableModules`.
 */
export function homeModules(holder: PermissionHolder): HomeModule[] {
  const open = TENANT_MODULES.filter(({ opens }) => opens(holder));
  return open
    .filter(
      ({ id, navigation }) =>
        id !== 'administration' ||
        open.length === 1 ||
        openPages(navigation, holder).some(({ href }) => !BACKGROUND_PAGES.includes(href)),
    )
    .map((module) => ({
      id: module.id,
      name: module.name,
      description: module.description,
      href: module.landing(holder),
      ...quickLinks(module, holder),
    }));
}
