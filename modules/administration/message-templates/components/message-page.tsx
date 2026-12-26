import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { languageName } from '@/modules/administration/regulatory-profile/profile-rules';
import { channelLabel, eventLabel } from '../message-catalogue';
import { isMessageRef, type MessageRef, type MessageSet } from '../message-template-query';
import type { MessageWordings } from '../message-template-rules';
import { getMessageWordings } from '../message-template-service';

/** What each set calls its place, and the code that changes it. */
export const MESSAGE_SETS = {
  own: { eyebrow: 'Administration', manage: 'notification_template.manage' },
  defaults: {
    eyebrow: 'Platform administration',
    manage: 'notification_default_template.manage',
  },
} as const satisfies Record<MessageSet, { eyebrow: string; manage: string }>;

export interface MessagePageData {
  wordings: MessageWordings;
  /** The message's name, as `Member admitted`. */
  title: string;
  /** Its channel and language, as `Email · Swahili`. */
  subtitle: string;
  /** Whether this person can change the wording. */
  editable: boolean;
  contextOrganisationId?: string;
}

/** What the message's page and its edit page share: who may read it, and its two texts. */
export async function MessagePage({
  set = 'own',
  message,
  title,
  children,
}: {
  set?: MessageSet;
  message: MessageRef;
  /** The heading while the message can't be shown. */
  title: string;
  children: (data: MessagePageData) => ReactNode;
}) {
  if (!isMessageRef(message)) notFound();
  const { eventCode, channel, language } = message;
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const wordings = canTenantWide(holder, 'notification_template.view')
    ? await load(getMessageWordings(eventCode, channel, language, set))
    : null;
  if (!wordings?.ok) {
    return (
      <>
        <PageHeader eyebrow={`${MESSAGE_SETS[set].eyebrow} · Message templates`} title={title} />
        <Paper>
          {!wordings || wordings.problem.code === 'forbidden' ? (
            <ForbiddenState />
          ) : (
            <ErrorState problem={wordings.problem} />
          )}
        </Paper>
      </>
    );
  }
  if (!wordings.value.own && !wordings.value.platform) notFound();
  return children({
    wordings: wordings.value,
    title: eventLabel(eventCode),
    subtitle: `${channelLabel(channel)} · ${languageName(language)}`,
    editable: canAllTenantWide(holder, withViews([MESSAGE_SETS[set].manage])),
    contextOrganisationId: resolved?.context.organization.id,
  });
}
