import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { TruncatedText } from '@/components/data-display/truncated-text';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { isPlatformOrganisation } from '@/config/application-context';
import { formatInstant } from '@/lib/format';
import { userStatusLabel } from '@/modules/administration/users/user-rules';
import {
  accountActionsNote,
  accountChipLabel,
  accountScopeNote,
  availableAccountActions,
  blockedAccountActions,
  canEditProfile,
} from '../account-rules';
import type { GlobalUserDetail } from '../global-user-contract';
import { AccountLifecycleActions } from './account-lifecycle-actions';
import { EditProfileButton } from './edit-profile-button';

// At most 320 px, and at most 60% of the viewport: a long institution name truncates inside its
// cell instead of widening the page at 375 px.
const NAME_MAX_WIDTH = 'min(320px, 60vw)';
const COLUMNS = ['Institution', 'Type', 'Status', 'Since'] as const;

interface GlobalAccountRecordProps {
  user: GlobalUserDetail;
  back: { href: string; label: string };
  eyebrow: string;
  holder: PermissionHolder;
  /** `profile.user_id`; null when the context couldn't be resolved. */
  signedInUserId: string | null;
  contextOrganisationId?: string;
}

function instantLabel(iso: string): string {
  const { date, time } = formatInstant(iso, 'UTC');
  return `${date}, ${time} UTC`;
}

/** An account across every institution (BG-10, spec §11.3): the global lifecycle in the hero
 * (Rulings 5–7), the profile with Edit profile (BG-17), and the institutions the account belongs
 * to. Its phone and last sign-in read "—" and "Never" when the platform has none. */
export function GlobalAccountRecord({
  user,
  back,
  eyebrow,
  holder,
  signedInUserId,
  contextOrganisationId,
}: GlobalAccountRecordProps) {
  // An institution's user record also reads the institution (`tenant.view`): without it a row is
  // text, not a link to a page that would refuse (and be audited as a denial).
  const institutionLinks = canTenantWide(holder, 'tenant.view');
  const actions = availableAccountActions(user.userStatus, holder);
  // The backend's ids on both sides, compared in one case (Ruling 6).
  const self = signedInUserId !== null && user.id.toLowerCase() === signedInUserId.toLowerCase();
  const blocked = blockedAccountActions(actions, { self });
  const note = accountActionsNote(user.userStatus, holder);
  const items: DescriptionItem[] = [
    { label: 'Display name', value: user.displayName },
    { label: 'Username', value: user.username },
    { label: 'Email', value: user.email },
    {
      label: 'Account',
      value: <StatusChip value={user.userStatus} label={userStatusLabel(user.userStatus)} />,
    },
    { label: 'Phone', value: user.phoneE164 ?? '—' },
    { label: 'Last sign-in', value: user.lastLoginAt ? instantLabel(user.lastLoginAt) : 'Never' },
    { label: 'Created', value: instantLabel(user.createdAt) },
    { label: 'User ID', value: <CopyIdButton value={user.id} label="User ID" /> },
  ];

  return (
    <>
      <RecordHero
        back={back}
        avatar={{ kind: 'person', name: user.displayName }}
        eyebrow={eyebrow}
        title={user.displayName}
        subtitle={`${user.username} · ${user.email}`}
        status={<StatusChip value={user.userStatus} label={accountChipLabel(user.userStatus)} />}
        actions={
          // Undefined, not an empty component: RecordHero renders its actions box whenever truthy.
          actions.length > 0 || note ? (
            <AccountLifecycleActions
              userId={user.id}
              userName={user.displayName}
              username={user.username}
              actions={actions}
              blocked={blocked}
              note={note}
              contextOrganisationId={contextOrganisationId}
            />
          ) : undefined
        }
      />
      <Box sx={{ mt: 4, display: 'grid', gap: 4 }}>
        <SectionCard
          title="Account"
          actions={
            canEditProfile(user.userStatus, holder) ? (
              <EditProfileButton
                userId={user.id}
                userName={user.displayName}
                displayName={user.displayName}
                phone={user.phoneE164}
                contextOrganisationId={contextOrganisationId}
              />
            ) : undefined
          }
        >
          <Alert severity="info" role="note" sx={{ mx: 4.5, mt: 3.5 }}>
            {accountScopeNote('platform')}
          </Alert>
          <DescriptionList items={items} />
        </SectionCard>
        <SectionCard
          title="Institutions"
          description={`${user.membershipCount} ${user.membershipCount === 1 ? 'membership' : 'memberships'}, newest first.`}
        >
          {user.memberships.length === 0 ? (
            <Typography sx={{ px: 4.5, py: 4 }}>This account has no memberships.</Typography>
          ) : (
            <TableContainer tabIndex={0} role="region" aria-label="Institutions table">
              <Table aria-label="Institutions" sx={{ minWidth: 640 }}>
                <TableHead>
                  <TableRow>
                    {COLUMNS.map((label) => (
                      <TableCell key={label}>{label}</TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {user.memberships.map((membership) => {
                    return (
                      <TableRow key={membership.membershipId}>
                        <TableCell>
                          {isPlatformOrganisation(membership.organisationId) ||
                          !institutionLinks ? (
                            // The platform organisation's own membership is this record: no link to
                            // the page you are on. Nor without `tenant.view` (above).
                            <Typography
                              variant="body2"
                              noWrap
                              title={membership.organisationName}
                              sx={{ display: 'block', maxWidth: NAME_MAX_WIDTH, fontWeight: 700 }}
                            >
                              {membership.organisationName}
                            </Typography>
                          ) : (
                            <Link
                              component={NextLink}
                              href={`/platform-admin/tenants/${membership.organisationId}/users/${user.id}`}
                              variant="body2"
                              noWrap
                              title={membership.organisationName}
                              sx={{ display: 'block', maxWidth: NAME_MAX_WIDTH, fontWeight: 700 }}
                            >
                              {membership.organisationName}
                              <LinkPendingIndicator />
                            </Link>
                          )}
                          <TruncatedText
                            value={membership.tenantCode}
                            maxWidth={NAME_MAX_WIDTH}
                            variant="caption"
                            color="textSecondary"
                          />
                        </TableCell>
                        <TableCell>
                          <StatusChip value={membership.type} />
                        </TableCell>
                        <TableCell>
                          <StatusChip value={membership.status} />
                        </TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          {formatInstant(membership.createdAt, 'UTC').date}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          )}
          {user.membershipCount > user.memberships.length && (
            <Typography
              variant="caption"
              sx={{ display: 'block', px: 4.5, py: 2.5, color: 'text.secondary' }}
            >
              Shows the newest {user.memberships.length} of {user.membershipCount} memberships.
            </Typography>
          )}
        </SectionCard>
      </Box>
    </>
  );
}
