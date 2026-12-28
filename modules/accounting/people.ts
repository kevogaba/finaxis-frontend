import type { ActorRef } from '@/lib/api/wire';
import { isSameUser } from '@/modules/administration/approvals/maker-checker';

/** Whether the caller is one of `actors`, who made, submitted or decided a record. */
export const isActor = (callerId: string, ...actors: readonly ActorRef[]): boolean =>
  actors.some((actor) => actor !== null && isSameUser(actor.id, callerId));
