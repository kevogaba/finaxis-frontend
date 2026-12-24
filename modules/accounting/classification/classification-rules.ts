import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { z } from 'zod';
import { parsePaging } from '@/lib/api/paging';
import type { GlAccount } from '../chart/chart-contract';
import { CASH_FLOW_SECTIONS, CLASSIFICATION_SCHEMES, labelFor } from '../reference-data';
import type {
  Classification,
  ClassificationRequirements,
  ReportingLine,
} from './classification-contract';

export const UNCLASSIFIED_PATH = '/accounting/accounts/unclassified';
export const classifyHref = (accountId: string) =>
  `/accounting/accounts/${accountId}/reporting-lines`;

/** The platform has no code of its own for this: the chart's view and update, tenant-wide. */
export const canReadClassifications = (holder: PermissionHolder) =>
  canTenantWide(holder, 'gl_account.view');
export const canClassify = (holder: PermissionHolder) =>
  canAllTenantWide(holder, withViews(['gl_account.update']));

const CLASSIFIABLE: readonly string[] = ['DRAFT', 'ACTIVE', 'INACTIVE'];

/** Why this account's lines can't change, or null when they can (`GlAccountClassificationService`). */
export function classifyBlocked(account: Pick<GlAccount, 'usage' | 'status'>): string | null {
  if (account.usage !== 'POSTABLE') return 'Only a postable account has reporting lines.';
  if (!CLASSIFIABLE.includes(account.status)) {
    return "Reporting lines can't change while the account is awaiting approval or cancelled.";
  }
  return null;
}

const BALANCE_SHEET = ['ASSET', 'LIABILITY', 'EQUITY'];

/** `ClassificationScheme.appliesTo`. A scheme this version doesn't know is left to the platform. */
export function schemeApplies(scheme: string, accountClass: string): boolean {
  if (scheme === 'CASH_FLOW') return BALANCE_SHEET.includes(accountClass);
  if (scheme === 'EQUITY_COMPONENT') return accountClass === 'EQUITY';
  return true;
}

export interface UnclassifiedQuery {
  scheme: string | null;
  page: number;
  size: number;
}

/** URL (`scheme`, `page`, `size`) to the validated query. */
export function parseUnclassifiedQuery(params: URLSearchParams): UnclassifiedQuery {
  const scheme = params.get('scheme');
  return {
    ...parsePaging(params, 20),
    scheme: CLASSIFICATION_SCHEMES.find((entry) => entry.value === scheme)?.value ?? null,
  };
}

/** The English label, else the first one, else the code. */
export const lineLabel = (labels: Readonly<Record<string, string>>, lineCode: string) =>
  labels.en ?? Object.values(labels)[0] ?? lineCode;

/** `Cash flow statement`, or `Regulatory return MSP2_05`: only returns have several forms. */
export const formTitle = (scheme: string, statementCode: string) =>
  scheme === statementCode
    ? labelFor(CLASSIFICATION_SCHEMES, scheme)
    : `${labelFor(CLASSIFICATION_SCHEMES, scheme)} ${statementCode}`;

/** The required schemes the account takes but holds no line in force for. */
export const missingSchemes = (
  account: Pick<GlAccount, 'accountClass'>,
  required: readonly string[],
  held: readonly Classification[],
) =>
  required.filter(
    (scheme) =>
      schemeApplies(scheme, account.accountClass) &&
      !held.some((row) => row.scheme === scheme && row.inForce),
  );

/** The platform's limit for one account. */
export const MAX_LINES = 50;
export const TOO_MANY_LINES = `An account can have at most ${MAX_LINES} lines. Clear some, then save.`;

/** The form's values: a line id for each field, empty for none. */
export const classificationFormSchema = z.object({
  lines: z
    .array(z.string())
    .refine((lines) => lines.filter((line) => line !== '').length <= MAX_LINES, TOO_MANY_LINES),
});

/** One item of the whole set a save sends. */
export interface ClassificationItem {
  scheme: string;
  statementCode: string;
  lineId: string;
}

/** Whether two sets say the same, whatever their order. */
export function sameSet(
  a: readonly ClassificationItem[],
  b: readonly ClassificationItem[],
): boolean {
  const keys = (items: readonly ClassificationItem[]) =>
    items
      .map((item) => `${item.scheme}|${item.statementCode}|${item.lineId}`)
      .sort()
      .join('\n');
  return keys(a) === keys(b);
}

export interface LineOption {
  id: string;
  label: string;
  /** The cash flow section, or null. */
  group: string | null;
}

/** One statement or return form, with the lines an account may take on it. */
export interface ClassificationField {
  scheme: string;
  statementCode: string;
  title: string;
  /** Whether the pack requires a line here. */
  hint: string;
  options: readonly LineOption[];
  /** The line held now; empty for none, or for one that is no longer in force. */
  value: string;
}

/** A required scheme needs one line in force, whichever of its forms holds it. */
function requirementHint(required: boolean, scheme: string, forms: number): string {
  if (!required) return 'Optional.';
  return forms === 1
    ? 'Required by your regulatory pack.'
    : `Your regulatory pack requires a line on at least one ${labelFor(CLASSIFICATION_SCHEMES, scheme).toLowerCase()}.`;
}

/**
 * The form's fields: one for each statement or return form that applies to the account's class, in
 * the platform's order. A line held in force is always an option, even if the read stopped short.
 */
export function classificationFields(
  account: Pick<GlAccount, 'accountClass'>,
  lines: readonly ReportingLine[],
  held: readonly Classification[],
  requirements: Pick<ClassificationRequirements, 'requiredSchemes'>,
): ClassificationField[] {
  const current = held.filter((row) => row.inForce);
  const fields = new Map<string, ClassificationField & { options: LineOption[] }>();
  const add = (line: Omit<ReportingLine, 'id'> & { id: string }) => {
    if (!schemeApplies(line.scheme, account.accountClass)) return;
    const key = `${line.scheme}|${line.statementCode}`;
    const field = fields.get(key) ?? {
      scheme: line.scheme,
      statementCode: line.statementCode,
      title: formTitle(line.scheme, line.statementCode),
      hint: '',
      options: [],
      value:
        current.find(
          (row) => row.scheme === line.scheme && row.statementCode === line.statementCode,
        )?.lineId ?? '',
    };
    fields.set(key, field);
    if (field.options.some((option) => option.id === line.id)) return;
    field.options.push({
      id: line.id,
      label: `${line.lineCode} · ${lineLabel(line.labels, line.lineCode)}`,
      group: line.section === null ? null : labelFor(CASH_FLOW_SECTIONS, line.section),
    });
  };
  // Equity is never cash (`ClassificationRequirements.requireNoEquityAsCash`). One already held is
  // still shown, below, so it can be changed.
  lines
    .filter((line) => !(account.accountClass === 'EQUITY' && line.section === 'CASH'))
    .forEach(add);
  current.forEach((row) => {
    add({ ...row, id: row.lineId, section: null });
  });
  const all = [...fields.values()];
  return all.map((field) => ({
    ...field,
    hint: requirementHint(
      requirements.requiredSchemes.includes(field.scheme),
      field.scheme,
      all.filter((other) => other.scheme === field.scheme).length,
    ),
  }));
}
