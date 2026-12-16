import Typography from '@mui/material/Typography';
import { ListToolbar, type ToolbarChip } from '@/components/data-display/list-toolbar';
import {
  AUDIT_ACTOR_TYPES,
  AUDIT_OUTCOMES,
  AUDIT_SEARCH_MAX,
  AUDIT_SEVERITIES,
} from '../audit-query';
import { AUDIT_ENTITY_TYPES, actionsForEntityType } from '../audit-vocabulary';
import { AuditActorPicker } from './audit-actor-picker';

interface AuditFiltersProps {
  entityType: string | undefined;
  resultLabel: string;
  actorChip: ToolbarChip | null;
  entityChip?: ToolbarChip | null;
  /** The person the events are about (`subjectUserId`), removable like the actor. */
  subjectChip?: ToolbarChip | null;
  action?: string;
  /** Offers the Actor search (it reads `/tenant/users`, so it needs `user.view`). */
  actorSearch?: boolean;
  /** The applied actor filter: the search starts over, empty, each time it changes. */
  actorId?: string;
  /** The Actor search's route; defaults to the tenant's. */
  actorSearchPath?: string;
  /** The zone the table/drawer render times in — passed through so the From/To fields can show a
   * helper naming the browser's own zone when it differs (entry stays in local time). */
  timeZone: string;
  /** The institution's branches (name order, one page's worth) for the Branch acted on select;
   * left out, the select is not offered (the platform's own log has no branches). */
  branchOptions?: readonly { value: string; label: string }[];
  /** The institution has more branches than the select lists. */
  branchOptionsTruncated?: boolean;
  /** Why the applied text search is not being sent, or null. */
  searchError?: string | null;
}

export function AuditFilters({
  entityType,
  resultLabel,
  actorChip,
  entityChip,
  subjectChip,
  action,
  actorSearch = false,
  actorId,
  actorSearchPath,
  timeZone,
  branchOptions,
  branchOptionsTruncated = false,
  searchError = null,
}: AuditFiltersProps) {
  const chips = [actorChip, subjectChip ?? null, entityChip ?? null].filter(
    (chip): chip is ToolbarChip => chip !== null,
  );
  return (
    <ListToolbar
      resultLabel={resultLabel}
      chips={chips}
      timeZone={timeZone}
      fields={[
        {
          kind: 'select',
          name: 'entityType',
          label: 'Entity type',
          allLabel: 'All entity types',
          options: AUDIT_ENTITY_TYPES,
          // A stale action from a different entity type would otherwise leave an out-of-range
          // Select value once the entity type narrows the Action list, and a record link's
          // entityId would be reinterpreted as an id of the new type.
          clears: ['action', 'entityId'],
        },
        {
          kind: 'select',
          name: 'action',
          label: 'Action',
          allLabel: 'All actions',
          options: actionsForEntityType(entityType, action),
        },
        {
          kind: 'search',
          name: 'q',
          label: 'Search text',
          placeholder: 'Action, entity or reason',
          error: searchError ?? undefined,
          maxLength: AUDIT_SEARCH_MAX,
        },
        {
          kind: 'select',
          name: 'outcome',
          label: 'Outcome',
          allLabel: 'Any outcome',
          options: AUDIT_OUTCOMES,
        },
        {
          kind: 'select',
          name: 'minSeverity',
          label: 'Severity',
          allLabel: 'Any severity',
          options: AUDIT_SEVERITIES,
        },
        ...(branchOptions
          ? [
              {
                kind: 'select' as const,
                name: 'branchId',
                label: 'Branch acted on',
                allLabel: 'All branches',
                options: branchOptions,
              },
            ]
          : []),
        {
          kind: 'select',
          name: 'actorType',
          label: 'Done by',
          allLabel: 'Anyone',
          options: AUDIT_ACTOR_TYPES,
        },
        { kind: 'datetime', name: 'occurredFrom', label: 'From' },
        // occurred_to is compared with a backend `le()` on sub-second timestamps, so the chosen
        // minute's last millisecond is stored, not its first (L06-M22).
        { kind: 'datetime', name: 'occurredTo', label: 'To', endOfMinute: true },
      ]}
    >
      {actorSearch && <AuditActorPicker actorId={actorId} searchPath={actorSearchPath} />}
      {branchOptions && branchOptionsTruncated && (
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          Branch acted on lists the first {branchOptions.length} branches by name.
        </Typography>
      )}
    </ListToolbar>
  );
}
