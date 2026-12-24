import { describe, expect, it } from 'vitest';
import { permissionHolder } from '@/auth/permissions';
import { permissionScopes } from '@/test/permission-scopes';
import type { Adoption } from './template-contract';
import {
  adoptionNextSteps,
  chooseLanguage,
  parseTemplateAccountsQuery,
  parseTemplatesQuery,
  requestBlock,
} from './template-rules';

const holder = (codes: string[]) =>
  permissionHolder({
    permissions: codes,
    permission_scopes: permissionScopes(codes),
  });
const ADOPT = ['gl_account.view', 'chart_template.adopt'];
const APPROVE = ['gl_account.view', 'chart_template.approve'];

const adoption = (overrides: Partial<Adoption> = {}): Adoption => ({
  id: 'a',
  templateId: 't',
  languageCode: 'en',
  status: 'PENDING_APPROVAL',
  accountCount: null,
  statusReason: null,
  createdBy: 'maker',
  createdAt: '2026-12-01T08:00:00Z',
  decidedBy: null,
  decidedAt: null,
  ...overrides,
});

describe('adoptionNextSteps', () => {
  it('lets the requester withdraw, and never decide', () => {
    expect(adoptionNextSteps(holder(ADOPT), adoption(), 'maker')).toEqual({
      actions: ['withdraw'],
    });
    expect(adoptionNextSteps(holder([...ADOPT, ...APPROVE]), adoption(), 'maker')).toEqual({
      actions: ['withdraw'],
      note: 'You requested this chart, so someone else must approve it.',
    });
  });

  it('lets a second person approve or reject, and never withdraw', () => {
    expect(adoptionNextSteps(holder([...ADOPT, ...APPROVE]), adoption(), 'checker')).toEqual({
      actions: ['approve', 'reject'],
    });
  });

  it('offers nothing without the code or the view it is paired with', () => {
    expect(adoptionNextSteps(holder(ADOPT), adoption(), 'other').actions).toEqual([]);
    expect(
      adoptionNextSteps(holder(['chart_template.approve']), adoption(), 'checker').actions,
    ).toEqual([]);
  });

  it.each(['APPROVED', 'REJECTED', 'WITHDRAWN', 'A_NEW_STATUS'])('offers nothing once %s', (s) => {
    expect(
      adoptionNextSteps(holder([...ADOPT, ...APPROVE]), adoption({ status: s }), 'maker').actions,
    ).toEqual([]);
  });
});

describe('requestBlock', () => {
  const state = { pending: null, approved: null, chartStarted: false };

  it('allows a request while the chart is empty and nothing is open or approved', () => {
    expect(requestBlock(state)).toBeNull();
  });

  it('names the first thing in the way, a request before the accounts it made', () => {
    const pending = adoption();
    const approved = adoption({ id: 'b', status: 'APPROVED' });
    expect(requestBlock({ ...state, pending })).toEqual({ kind: 'pending', adoptionId: 'a' });
    expect(requestBlock({ ...state, approved, chartStarted: true })).toEqual({
      kind: 'approved',
      adoptionId: 'b',
    });
    expect(requestBlock({ ...state, chartStarted: true })).toEqual({ kind: 'chart-started' });
  });
});

describe('queries', () => {
  it('ignores a status it does not know', () => {
    expect(parseTemplatesQuery(new URLSearchParams('status=REJECTED&page=2'))).toEqual({
      page: 2,
      size: 20,
      status: 'REJECTED',
    });
    expect(parseTemplatesQuery(new URLSearchParams('status=NOPE')).status).toBeNull();
  });

  it('takes a language only from the ones on offer', () => {
    const languages = { codes: ['en', 'sw'], defaultCode: 'en', complete: true };
    expect(chooseLanguage(languages, 'sw')).toBe('sw');
    expect(chooseLanguage(languages, 'fr')).toBe('en');
    expect(chooseLanguage(languages, null)).toBe('en');
    expect(parseTemplateAccountsQuery(new URLSearchParams('language=sw&size=50'))).toEqual({
      page: 0,
      size: 50,
      language: 'sw',
    });
  });
});
