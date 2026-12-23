import Alert from '@mui/material/Alert';
import type { PermissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import type { UserSummary } from '@/modules/administration/users/user-contract';
import { onboardingState, userStatusLabel } from '@/modules/administration/users/user-rules';
import {
  accountActions,
  accountChipLabel,
  accountScopeNote,
  membershipChipLabel,
} from '../account-rules';
import { AccountLifecycleActions } from './account-lifecycle-actions';

interface AccountRecordProps {
  user: UserSummary;
  back: { href: string; label: string };
  eyebrow: string;
  /** "Membership in Acme SACCO". */
  membershipLabel: string;
  holder: PermissionHolder;
  /** `profile.user_id`; null when the context couldn't be resolved. */
  signedInUserId: string | null;
  contextOrganisationId?: string;
}

/** A person's record as an institution's user (spec §11.2): the global account lifecycle in the
 * hero (Rulings 5–7); the membership is the one the route read it through. The account across all
 * institutions is `GlobalAccountRecord`. */
export function AccountRecord({
  user,
  back,
  eyebrow,
  membershipLabel,
  holder,
  signedInUserId,
  contextOrganisationId,
}: AccountRecordProps) {
  // The backend's ids on both sides, compared in one case (Ruling 6).
  const self = user.id.toLowerCase() === signedInUserId?.toLowerCase();
  const { actions, note } = accountActions({ status: user.userStatus, self }, holder);
  const onboarding = onboardingState(user.membershipStatus, user.userStatus);
  const items: DescriptionItem[] = [
    { label: 'Display name', value: user.displayName },
    { label: 'Username', value: user.username },
    { label: 'Email', value: user.email },
    {
      label: 'Account',
      value: <StatusChip value={user.userStatus} label={userStatusLabel(user.userStatus)} />,
    },
    { label: membershipLabel, value: <StatusChip value={user.membershipStatus} /> },
    {
      label: 'Onboarding',
      value: <StatusChip value={onboarding.key} label={onboarding.label} tone={onboarding.tone} />,
    },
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
        status={
          <>
            <StatusChip value={user.userStatus} label={accountChipLabel(user.userStatus)} />
            <StatusChip
              value={user.membershipStatus}
              label={membershipChipLabel(user.membershipStatus)}
            />
          </>
        }
        actions={
          <AccountLifecycleActions
            userId={user.id}
            userName={user.displayName}
            username={user.username}
            actions={actions}
            // The account across institutions: phone, last sign-in, Edit profile and the person's
            // other institutions. It needs `user.view`, as this record does.
            links={[
              { id: 'account', label: 'View account', href: `/platform-admin/users/${user.id}` },
            ]}
            contextOrganisationId={contextOrganisationId}
          />
        }
        note={note ?? undefined}
      />
      <PageStack>
        <SectionCard title="Details">
          <Alert severity="info" role="note" sx={{ mx: 4.5, mt: 3.5 }}>
            {accountScopeNote('institution')}
          </Alert>
          <DescriptionList items={items} />
        </SectionCard>
      </PageStack>
    </>
  );
}
