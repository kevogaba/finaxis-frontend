import type { MessageTemplate } from './message-template-contract';

export interface MessageWordings {
  own: MessageTemplate | null;
  platform: MessageTemplate | null;
}

/** One message's rows: at most the institution's and the platform's. */
export const wordingsOf = (templates: readonly MessageTemplate[]): MessageWordings => ({
  own: templates.find(({ own }) => own) ?? null,
  platform: templates.find(({ own }) => !own) ?? null,
});

/** Whose wording goes out (`NotificationTemplateResolver`): the institution's while it is on. */
export function sentWording({ own, platform }: MessageWordings): 'own' | 'platform' | 'none' {
  if (own?.active) return 'own';
  return platform?.active ? 'platform' : 'none';
}

export const SENT_LABELS = {
  own: 'Your wording is sent',
  platform: "The platform's wording is sent",
  none: 'Nothing is sent in this language',
} as const;

/** Whose text a row of the list is. */
export function wordingLabel({ own, active }: Pick<MessageTemplate, 'own' | 'active'>): string {
  if (!own) return "Platform's";
  return active ? "Your institution's" : "Your institution's, off";
}
