import Box from '@mui/material/Box';
import Breadcrumbs from '@mui/material/Breadcrumbs';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { ErrorState } from '@/components/data-display/error-state';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import NextLink from '@/components/navigation/next-link';
import type { Loaded } from '@/lib/api/load';
import { makerLabel } from '@/modules/administration/approvals/components/request-facts';
import type { GlAccount } from '../chart-contract';
import {
  ACCOUNT_CLASSES,
  ACCOUNT_USAGES,
  CONTROL_SUBLEDGER_KINDS,
  BALANCE_WATCH_KINDS,
  DESIGNATIONS,
  GL_ACCOUNT_STATUSES,
  labelFor,
  NORMAL_BALANCES,
  statusTone,
} from '../../reference-data';

const yesNo = (value: boolean) => (value ? 'Yes' : 'No');

const accountHref = (id: string) => `/accounting/accounts/${id}`;

interface AccountRecordProps {
  account: GlAccount;
  /** The ancestors, root first (the account itself excluded), or why they could not be read. */
  ancestry: Loaded<readonly GlAccount[]>;
  callerId: string;
}

/**
 * The record's body (server-rendered): the details, and the hierarchy as a breadcrumb of links.
 */
export function AccountRecord({ account, ancestry, callerId }: AccountRecordProps) {
  const parent = ancestry.ok ? ancestry.value.at(-1) : undefined;
  const items: DescriptionItem[] = [
    { label: 'Code', value: account.code },
    { label: 'Name', value: account.name },
    { label: 'Class', value: labelFor(ACCOUNT_CLASSES, account.accountClass) },
    { label: 'Usage', value: labelFor(ACCOUNT_USAGES, account.usage) },
    {
      label: 'Status',
      value: (
        <StatusChip
          value={account.status}
          label={labelFor(GL_ACCOUNT_STATUSES, account.status)}
          tone={statusTone(account.status)}
        />
      ),
    },
    ...(account.statusReason ? [{ label: 'Status reason', value: account.statusReason }] : []),
    { label: 'Normal balance', value: labelFor(NORMAL_BALANCES, account.normalBalance) },
    {
      label: 'Parent account',
      value: ancestry.ok ? (
        parent ? (
          <Link component={NextLink} href={accountHref(parent.id)}>
            {parent.code} {parent.name}
          </Link>
        ) : (
          '—'
        )
      ) : (
        'Unavailable'
      ),
    },
    { label: 'Description', value: account.description ?? '—' },
    { label: 'Contra account', value: yesNo(account.isContraAccount) },
    { label: 'Manual posting allowed', value: yesNo(account.manualPostingAllowed) },
    { label: 'Control account', value: yesNo(account.isControlAccount) },
    {
      label: 'Control sub-ledger kind',
      value: account.controlSubledgerKind
        ? labelFor(CONTROL_SUBLEDGER_KINDS, account.controlSubledgerKind)
        : '—',
    },
    { label: 'Currency', value: account.currencyCode },
    {
      label: 'Designation',
      value: account.designation ? labelFor(DESIGNATIONS, account.designation) : '—',
    },
    {
      label: 'Balance watch',
      value: account.balanceWatch ? labelFor(BALANCE_WATCH_KINDS, account.balanceWatch) : '—',
    },
    { label: 'Monetary', value: yesNo(account.isMonetary) },
    { label: 'Created by', value: makerLabel(account.createdBy, callerId) },
    { label: 'Submitted by', value: makerLabel(account.submittedBy, callerId) },
    { label: 'Approved by', value: makerLabel(account.approvedBy, callerId) },
    { label: 'Account ID', value: <CopyIdButton value={account.id} label="Account ID" /> },
  ];

  return (
    <>
      <SectionCard title="Details">
        <DescriptionList items={items} />
      </SectionCard>
      <SectionCard title="Hierarchy">
        {!ancestry.ok ? (
          <ErrorState problem={ancestry.problem} />
        ) : ancestry.value.length === 0 ? (
          <Typography sx={{ px: 4.5, py: 4, color: 'text.secondary' }}>
            This is a top-level account.
          </Typography>
        ) : (
          <Box sx={{ px: 4.5, py: 4, minWidth: 0 }}>
            <Breadcrumbs aria-label="Account hierarchy" sx={{ overflowWrap: 'anywhere' }}>
              {ancestry.value.map((ancestor) => (
                <Link key={ancestor.id} component={NextLink} href={accountHref(ancestor.id)}>
                  {ancestor.code} {ancestor.name}
                </Link>
              ))}
              <Typography sx={{ fontWeight: 650 }}>
                {account.code} {account.name}
              </Typography>
            </Breadcrumbs>
          </Box>
        )}
      </SectionCard>
    </>
  );
}
