import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { parsePaging } from '@/lib/api/paging';
import { shortId } from '@/lib/format';
import { isSameUser } from '@/modules/administration/approvals/maker-checker';
import { languageName } from '@/modules/administration/regulatory-profile/profile-rules';
import { CHART_TEMPLATE_ADOPTION_STATUSES } from '../reference-data';
import type { Adoption, ChartTemplate } from './template-contract';

export const TEMPLATES_PATH = '/accounting/accounts/templates';
export const templatePath = (templateId: string) => `${TEMPLATES_PATH}/${templateId}`;
export const adoptionPath = (adoptionId: string) => `${TEMPLATES_PATH}/requests/${adoptionId}`;

export type AdoptionAction = 'approve' | 'reject' | 'withdraw';

/** Every route checks its code and the paired view tenant-wide. */
const holds = (holder: PermissionHolder, code: string) =>
  canAllTenantWide(holder, withViews([code]));

export function canReadTemplates(holder: PermissionHolder): boolean {
  return canTenantWide(holder, 'gl_account.view');
}

export function canRequestTemplate(holder: PermissionHolder): boolean {
  return holds(holder, 'chart_template.adopt');
}

/**
 * What this person may do with a request now, and the note when the next step is someone else's:
 * only its requester withdraws it, and only someone else decides it. The platform decides again.
 */
export function adoptionNextSteps(
  holder: PermissionHolder,
  adoption: Adoption,
  callerId: string | null,
): { actions: AdoptionAction[]; note?: string } {
  if (adoption.status !== 'PENDING_APPROVAL') return { actions: [] };
  const approves = holds(holder, 'chart_template.approve');
  if (!isSameUser(adoption.createdBy, callerId)) {
    return { actions: approves ? ['approve', 'reject'] : [] };
  }
  return {
    actions: canRequestTemplate(holder) ? ['withdraw'] : [],
    ...(approves
      ? { note: 'You requested this chart, so someone else must approve it.' }
      : undefined),
  };
}

/** What stands in the way of a new request. */
export interface RequestState {
  pending: Adoption | null;
  approved: Adoption | null;
  /** The chart has an account; a cancelled draft doesn't count. */
  chartStarted: boolean;
}

export type RequestBlock =
  { kind: 'pending' | 'approved'; adoptionId: string } | { kind: 'chart-started' };

/** The first thing in the way, or null. An approved request comes before the accounts it made. */
export function requestBlock(state: RequestState): RequestBlock | null {
  if (state.pending) return { kind: 'pending', adoptionId: state.pending.id };
  if (state.approved) return { kind: 'approved', adoptionId: state.approved.id };
  return state.chartStarted ? { kind: 'chart-started' } : null;
}

/** The languages a template can be read and adopted in. */
export interface TemplateLanguages {
  codes: readonly string[];
  defaultCode: string;
  /** False when the pack's languages couldn't be read, so English alone is offered (AG-59). */
  complete: boolean;
}

export function chooseLanguage(languages: TemplateLanguages, requested: string | null): string {
  return requested !== null && languages.codes.includes(requested)
    ? requested
    : languages.defaultCode;
}

export function templateLabel(template: ChartTemplate): string {
  return `${template.name}, version ${template.versionNumber}`;
}

/** A template's name from the offered ones; one no longer offered shows a short id. */
export function templateName(templateId: string, templates: readonly ChartTemplate[]): string {
  return (
    templates.find((template) => template.id === templateId)?.name ??
    `Template ${shortId(templateId)}`
  );
}

export interface TemplatesQuery {
  page: number;
  size: number;
  status: string | null;
}

/** URL → the requests list. An unknown `status` is ignored: the platform would refuse it. */
export function parseTemplatesQuery(params: URLSearchParams): TemplatesQuery {
  const status = params.get('status');
  return {
    ...parsePaging(params, 20),
    status: CHART_TEMPLATE_ADOPTION_STATUSES.find((entry) => entry.value === status)?.value ?? null,
  };
}

/** URL → a template's accounts. The language is checked against the ones on offer later. */
export function parseTemplateAccountsQuery(params: URLSearchParams) {
  return { ...parsePaging(params, 20), language: params.get('language') };
}

export function isTemplateNotFound(code: string | null): boolean {
  return code === 'accounting.chart_template_not_found' || code === 'resource_not_found';
}

export function isAdoptionNotFound(code: string | null): boolean {
  return code === 'accounting.chart_template_adoption_not_found' || code === 'resource_not_found';
}

/** The languages some names or labels are in, English first. */
export function languagesOf(names: readonly Readonly<Record<string, string>>[]): string[] {
  const codes = [...new Set(names.flatMap((name) => Object.keys(name)))].sort();
  return codes.includes('en') ? ['en', ...codes.filter((code) => code !== 'en')] : codes;
}

/** A name column's heading, which says the language only where there is more than one. */
export function nameHeading(code: string, shown: readonly string[]): string {
  return shown.length === 1 ? 'Name' : `Name (${languageName(code)})`;
}
