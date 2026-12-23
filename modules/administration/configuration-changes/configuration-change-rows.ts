import { formatInstant, shortId } from '@/lib/format';
import type { ConfigurationChange } from './configuration-change-contract';
import { CONFIGURATION_ENTITY_TYPES } from './configuration-change-query';

export interface ConfigurationChangeLookups {
  names: ReadonlyMap<string, string>;
  timeZone: string;
}

export interface ConfigurationChangeLinks {
  detail: (changeId: string) => string;
  actor: (actorUserId: string) => string;
}

export interface ConfigurationChangeRow {
  id: string;
  date: string;
  time: string;
  actorLabel: string;
  actorFilterHref: string | null;
  approverLabel: string | null;
  entityLabel: string;
  columnLabel: string;
  kindLabel: string;
  oldLabel: string;
  newLabel: string;
  masked: boolean;
  detailHref: string;
}

/** A tenant setting is named by its type alone: its key is the column, and its id is the institution. */
export function configurationEntityLabel(entityType: string, entityId: string): string {
  return entityType === 'TENANT_SETTING'
    ? entityTypeName(entityType)
    : `${entityTypeName(entityType)} · ${shortId(entityId)}`;
}

export function entityTypeName(entityType: string): string {
  return CONFIGURATION_ENTITY_TYPES.find((type) => type.value === entityType)?.label ?? entityType;
}

/** The change kind in words. An unknown kind shows as the platform sent it. */
export function changeKindLabel(kind: string): string {
  switch (kind) {
    case 'ADD':
      return 'Added';
    case 'MODIFY':
      return 'Changed';
    case 'DELETE':
      return 'Removed';
    default:
      return kind;
  }
}

/**
 * One side of a change as the table and the drawer show it. A masked value reads "Hidden"; a side
 * the change kind does not have reads "—"; a JSON `null` reads "Empty"; a JSON string reads as its
 * text, and other JSON as its compact form.
 */
export function valueText(json: string | null, masked: boolean): string {
  if (json === null) return '—';
  if (masked) return 'Hidden';
  try {
    const parsed: unknown = JSON.parse(json);
    if (parsed === null) return 'Empty';
    if (typeof parsed === 'string') return parsed === '' ? 'Empty text' : parsed;
    return JSON.stringify(parsed);
  } catch {
    return json;
  }
}

/**
 * One side in the drawer: as `valueText`, except that an object or array is pretty-printed (the
 * table keeps it compact). A side the change kind does not have is null, not a dash.
 */
export function valueDetail(json: string | null, masked: boolean): string | null {
  if (json === null) return null;
  if (masked) return 'Hidden';
  try {
    const parsed: unknown = JSON.parse(json);
    if (typeof parsed === 'object' && parsed !== null) return JSON.stringify(parsed, null, 2);
  } catch {
    return json;
  }
  return valueText(json, masked);
}

/** The table's row view-model for one page of configuration changes. */
export function toConfigurationChangeRows(
  changes: readonly ConfigurationChange[],
  lookups: ConfigurationChangeLookups,
  links: ConfigurationChangeLinks,
): ConfigurationChangeRow[] {
  return changes.map((change) => {
    const when = formatInstant(change.occurredAt, lookups.timeZone);
    return {
      id: change.id,
      date: when.date,
      time: when.time,
      actorLabel: change.actorUserId
        ? (lookups.names.get(change.actorUserId) ?? shortId(change.actorUserId))
        : 'System',
      actorFilterHref: change.actorUserId ? links.actor(change.actorUserId) : null,
      approverLabel: change.approvedBy
        ? (lookups.names.get(change.approvedBy) ?? shortId(change.approvedBy))
        : null,
      entityLabel: configurationEntityLabel(change.entityType, change.entityId),
      columnLabel: change.columnAffected,
      kindLabel: changeKindLabel(change.changeKind),
      oldLabel: valueText(change.oldValueJson, change.valueMasked),
      newLabel: valueText(change.newValueJson, change.valueMasked),
      masked: change.valueMasked,
      detailHref: links.detail(change.id),
    };
  });
}
