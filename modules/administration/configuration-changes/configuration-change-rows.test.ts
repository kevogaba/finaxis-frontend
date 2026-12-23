import { describe, expect, it } from 'vitest';
import type { ConfigurationChange } from './configuration-change-contract';
import {
  changeKindLabel,
  toConfigurationChangeRows,
  valueDetail,
  valueText,
} from './configuration-change-rows';

const JANE = '55555555-5555-4555-8555-555555555555';
const CHECKER = '5c5c5c5c-5c5c-4c5c-8c5c-5c5c5c5c5c5c';

function change(overrides: Partial<ConfigurationChange>): ConfigurationChange {
  return {
    id: '7d1c0e2a-3b4c-4d5e-8f60-718293a4b5c6',
    occurredAt: '2026-09-07T07:59:00Z',
    actorType: 'USER',
    actorUserId: JANE,
    approvedBy: null,
    branchId: null,
    module: 'lifecycle',
    entityType: 'TENANT_SETTING',
    entityId: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
    tableAffected: 'organisation_setting',
    columnAffected: 'value',
    changeKind: 'MODIFY',
    oldValueJson: '"30"',
    newValueJson: '"60"',
    valueMasked: false,
    requestId: 'req-1',
    ...overrides,
  };
}

describe('configuration change values', () => {
  it('shows a masked value as Hidden, on either side', () => {
    expect(valueText('"***REDACTED***"', true)).toBe('Hidden');
  });

  it('shows a missing side as a dash and a JSON null as Empty', () => {
    expect(valueText(null, false)).toBe('—');
    expect(valueText('null', false)).toBe('Empty');
  });

  it('reads a JSON string as its text and other JSON as compact JSON', () => {
    expect(valueText('"Fee income"', false)).toBe('Fee income');
    expect(valueText('true', false)).toBe('true');
    expect(valueText('{"days":30}', false)).toBe('{"days":30}');
  });

  it('shows an empty string as Empty text, not as Empty (JSON null) or a dash', () => {
    expect(valueText('""', false)).toBe('Empty text');
  });

  it('pretty-prints an object or array in the drawer, and nothing else', () => {
    expect(valueDetail('{"days":30}', false)).toBe('{\n  "days": 30\n}');
    expect(valueDetail('[1,2]', false)).toBe('[\n  1,\n  2\n]');
    expect(valueDetail('"Fee income"', false)).toBe('Fee income');
    expect(valueDetail('null', false)).toBe('Empty');
    expect(valueDetail(null, false)).toBeNull();
    expect(valueDetail('"***REDACTED***"', true)).toBe('Hidden');
  });

  it('names the change kind in words', () => {
    expect(changeKindLabel('ADD')).toBe('Added');
    expect(changeKindLabel('MODIFY')).toBe('Changed');
    expect(changeKindLabel('DELETE')).toBe('Removed');
  });
});

describe('configuration change rows', () => {
  const lookups = {
    names: new Map([
      [JANE, 'Jane Wanjiru'],
      [CHECKER, 'Amina Hassan'],
    ]),
    timeZone: 'Africa/Nairobi',
  };
  const links = {
    detail: (id: string) => `/admin/configuration-changes?event=${id}`,
    actor: (id: string) => `/admin/configuration-changes?actorId=${id}`,
  };

  it('names the actor, the approver and the entity, in the institution zone', () => {
    const [row] = toConfigurationChangeRows(
      [change({ approvedBy: CHECKER, entityType: 'GL_ACCOUNT' })],
      lookups,
      links,
    );
    expect(row).toMatchObject({
      date: '07 Sep 2026',
      time: '10:59',
      actorLabel: 'Jane Wanjiru',
      actorFilterHref: `/admin/configuration-changes?actorId=${JANE}`,
      approverLabel: 'Amina Hassan',
      columnLabel: 'value',
      kindLabel: 'Changed',
      oldLabel: '30',
      newLabel: '60',
      masked: false,
      detailHref: '/admin/configuration-changes?event=7d1c0e2a-3b4c-4d5e-8f60-718293a4b5c6',
    });
    expect(row?.entityLabel.startsWith('GL account · ')).toBe(true);
  });

  it('names a tenant setting by its type alone, with its key as the column', () => {
    const [row] = toConfigurationChangeRows(
      [change({ entityType: 'TENANT_SETTING', columnAffected: 'audit_retention_days' })],
      lookups,
      links,
    );
    expect(row?.entityLabel).toBe('Setting');
    expect(row?.columnLabel).toBe('audit_retention_days');
  });

  it('labels a system write as System and leaves the approver out when there is none', () => {
    const [row] = toConfigurationChangeRows(
      [change({ actorType: 'SYSTEM', actorUserId: null, changeKind: 'ADD', oldValueJson: null })],
      lookups,
      links,
    );
    expect(row).toMatchObject({
      actorLabel: 'System',
      actorFilterHref: null,
      approverLabel: null,
      kindLabel: 'Added',
      oldLabel: '—',
    });
  });

  it('shows a masked change as Hidden on both sides', () => {
    const [row] = toConfigurationChangeRows(
      [
        change({
          valueMasked: true,
          oldValueJson: '"***REDACTED***"',
          newValueJson: '"***REDACTED***"',
        }),
      ],
      lookups,
      links,
    );
    expect(row).toMatchObject({ masked: true, oldLabel: 'Hidden', newLabel: 'Hidden' });
  });
});
