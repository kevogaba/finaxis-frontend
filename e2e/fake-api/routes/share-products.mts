import { randomUUID } from 'node:crypto';
import {
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeShareProduct, FakeShareProductVersion } from '../state.mts';
import { businessDateOf } from './fiscal-calendar.mts';
import { makerCheckerRequired } from './settings.mts';

/**
 * The share products and their versioned terms (platform #553, V101, `ShareProductController`,
 * `ShareProductVersionController`). Mirrors the platform's answers, status codes and check order: the
 * permission, the product, the start's window, the amounts, the version it follows, the pack, the
 * by-laws' minimum, the mapping set, and last the one-pending rule, which the platform's unique index
 * answers at the insert.
 */

const PRODUCTS = '/api/v1/tenant/share-products';
const VERSIONS = '/api/v1/tenant/share-product-versions';
const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const wireDate = (iso: string) => iso.split('-').reverse().join('-');

function shift(iso: string, change: (date: Date) => void): string {
  const date = new Date(`${iso}T00:00:00Z`);
  change(date);
  return date.toISOString().slice(0, 10);
}

const refuse = (code: string, detail: string, status = 422) =>
  problem(status, `shares.${code}`, detail);
const notFound = () => problem(404, 'resource_not_found', 'The requested resource was not found.');
const invalid = () => problem(400, 'validation_failed', 'Validation failed.');

const digitsOf = (currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
    .maximumFractionDigits ?? 2;

/** The platform answers an amount at its currency's own decimals. */
const amountText = (amount: string, currency: string) => Number(amount).toFixed(digitsOf(currency));

function productWire(product: FakeShareProduct) {
  return {
    id: product.id,
    code: product.code,
    name: product.name,
    share_class: product.shareClass,
    currency_code: product.currencyCode,
    created_at: product.createdAt,
    row_version: 0,
  };
}

function versionWire(version: FakeShareProductVersion, currency: string) {
  return {
    id: version.id,
    share_product_id: version.productId,
    version_number: version.versionNumber,
    status: version.status,
    effective_from: wireDate(version.effectiveFrom),
    effective_to: version.effectiveTo === null ? null : wireDate(version.effectiveTo),
    currency_code: currency,
    par_value: amountText(version.parValue, currency),
    minimum_paid: amountText(version.minimumPaid, currency),
    transferable: version.transferable,
    refund_rule: version.refundRule,
    seizable_on_default: version.seizableOnDefault,
    mapping_set_id: version.mappingSetId,
    regulator_approval_reference: version.regulatorApprovalReference,
    proposed_by: version.proposedBy,
    proposed_at: version.proposedAt,
    decided_by: version.decidedBy,
    decided_at: version.decidedAt,
    decision_reason: version.decisionReason,
    row_version: version.rowVersion,
  };
}

const productsOf = ({ state, organisation }: AccessContext) =>
  (state.shareProducts ?? []).filter((product) => product.organisationId === organisation.id);

function findProduct(access: AccessContext, id: string | undefined): FakeShareProduct {
  const product = productsOf(access).find((row) => row.id === id);
  if (!product) throw notFound();
  return product;
}

const versionsOf = ({ state }: AccessContext, productId: string) =>
  (state.shareProductVersions ?? []).filter((version) => version.productId === productId);

function findVersion(access: AccessContext, id: string | undefined) {
  const version = (access.state.shareProductVersions ?? []).find((row) => row.id === id);
  if (!version) throw notFound();
  return { version, product: findProduct(access, version.productId) };
}

function reader(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  requirePermission(access, 'share_product.view');
  return access;
}

function writer(context: RouteContext, permission: string): AccessContext {
  const access = requireContext(context);
  requireAuthority(access, [permission]);
  requireTenantContext(access);
  requirePermission(access, permission);
  return access;
}

async function create(context: RouteContext): Promise<void> {
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['code', 'name', 'share_class']);
  const code = stringField(body, 'code', { required: true }) ?? '';
  const name = stringField(body, 'name', { required: true }) ?? '';
  const shareClass = body.share_class;
  if (shareClass !== 'COMPULSORY' && shareClass !== 'VOLUNTARY') throw invalid();
  const access = writer(context, 'share_product.propose');
  sendIdempotentWith(context, raw, () => {
    if (!/^[A-Z][A-Z0-9_]{0,19}$/.test(code) || name.trim() === '' || name.length > 200) {
      throw refuse('product_invalid', 'The code or the name is not valid.');
    }
    if (productsOf(access).some((product) => product.code === code)) {
      throw refuse('product_code_taken', 'A share product with this code already exists.', 409);
    }
    const product: FakeShareProduct = {
      id: randomUUID(),
      organisationId: access.organisation.id,
      code,
      name,
      shareClass,
      currencyCode: access.organisation.baseCurrencyCode,
      createdAt: new Date().toISOString(),
    };
    access.state.shareProducts = [...(access.state.shareProducts ?? []), product];
    return { status: 201, body: productWire(product) };
  });
}

type Terms = Pick<
  FakeShareProductVersion,
  | 'effectiveFrom'
  | 'parValue'
  | 'minimumPaid'
  | 'transferable'
  | 'refundRule'
  | 'seizableOnDefault'
  | 'mappingSetId'
  | 'regulatorApprovalReference'
>;

function termsOf(raw: unknown): Terms {
  const body = objectBody(raw, [
    ...['effective_from', 'par_value', 'minimum_paid', 'transferable', 'refund_rule'],
    ...['seizable_on_default', 'mapping_set_id', 'regulator_approval_reference'],
  ]);
  const text = (key: string) => stringField(body, key, { required: true }) ?? '';
  const from = text('effective_from');
  if (!/^\d{2}-\d{2}-\d{4}$/.test(from)) {
    throw problem(400, 'invalid_json', 'Malformed request body.');
  }
  const { transferable, seizable_on_default: seizable, refund_rule: refundRule } = body;
  const [parValue, minimumPaid, mappingSetId] = [
    text('par_value'),
    text('minimum_paid'),
    text('mapping_set_id'),
  ];
  if (
    typeof transferable !== 'boolean' ||
    typeof seizable !== 'boolean' ||
    (refundRule !== 'NEVER' && refundRule !== 'AT_EXIT') ||
    !AMOUNT.test(parValue) ||
    !AMOUNT.test(minimumPaid) ||
    !UUID.test(mappingSetId)
  ) {
    throw invalid();
  }
  return {
    effectiveFrom: wireDate(from),
    parValue,
    minimumPaid,
    transferable,
    refundRule,
    seizableOnDefault: seizable,
    mappingSetId,
    regulatorApprovalReference: stringField(body, 'regulator_approval_reference', {
      required: false,
    }),
  };
}

function requireStartInWindow(access: AccessContext, from: string): void {
  const today = businessDateOf(access.state, access.organisation.id);
  if (today === null) {
    throw refuse('business_date_missing', 'The organisation has no business date.', 409);
  }
  if (from < today) {
    throw refuse('effective_from_past', 'The terms must start on or after the business date.');
  }
  const latest = shift(today, (date) => {
    date.setUTCFullYear(date.getUTCFullYear() + 1);
  });
  if (from > latest) {
    throw refuse('effective_from_too_far', 'The terms must start within one year.');
  }
}

/** A key the pack in force lacks, which it reads only for a term the key bounds. */
function packKey(
  access: AccessContext,
  key: 'compulsory_shares_seizable' | 'share_terms_increase_requires_approval',
): boolean {
  const value = access.state.sharePack?.[key];
  if (value === undefined) {
    throw problem(409, 'regulatory.parameter_missing', 'The pack does not hold the parameter.');
  }
  return value;
}

/** `ShareTermsPolicyChecks.requireAdmissible`: at the proposal, and again at the approval. */
function requireAdmissible(
  access: AccessContext,
  product: FakeShareProduct,
  terms: Terms,
  predecessor: FakeShareProductVersion | undefined,
): void {
  const digits = digitsOf(product.currencyCode);
  const fits = (amount: string) => (amount.split('.')[1] ?? '').replace(/0+$/, '').length <= digits;
  if (!fits(terms.parValue) || !fits(terms.minimumPaid) || Number(terms.parValue) === 0) {
    throw refuse('terms_invalid', 'The par value is positive and both amounts fit the currency.');
  }
  if (predecessor && terms.effectiveFrom <= predecessor.effectiveFrom) {
    throw refuse('starts_before_predecessor', 'The terms must start after those they follow.');
  }
  const compulsory = product.shareClass === 'COMPULSORY';
  if (terms.refundRule === 'AT_EXIT') {
    throw refuse('refund_not_allowed', 'The regulatory pack does not allow a refund.');
  }
  if (terms.seizableOnDefault && compulsory && !packKey(access, 'compulsory_shares_seizable')) {
    throw refuse('seizure_not_allowed', 'Compulsory shares may not be seized.');
  }
  const raised =
    predecessor !== undefined &&
    (Number(terms.parValue) > Number(predecessor.parValue) ||
      Number(terms.minimumPaid) > Number(predecessor.minimumPaid));
  if (
    raised &&
    terms.regulatorApprovalReference === null &&
    packKey(access, 'share_terms_increase_requires_approval')
  ) {
    throw refuse('approval_reference_required', "It needs the regulator's reference.");
  }
  if (compulsory) requireBylawMinimum(access, terms);
  const set = (access.state.mappingSets ?? []).find((row) => row.id === terms.mappingSetId);
  if (!set) throw problem(404, 'accounting.mapping_set_not_found', 'Mapping set not found.');
  if (set.status !== 'APPROVED') {
    throw problem(409, 'accounting.mapping_set_not_approved', 'The set is not approved.');
  }
}

function requireBylawMinimum(access: AccessContext, terms: Terms): void {
  const inForce = (access.state.bylaws ?? []).find(
    (version) =>
      version.organisationId === access.organisation.id &&
      ['APPROVED', 'SUPERSEDED'].includes(version.status) &&
      version.effectiveFrom <= terms.effectiveFrom &&
      (version.effectiveTo === null || version.effectiveTo >= terms.effectiveFrom),
  );
  if (!inForce) throw problem(409, 'member.bylaw_version_missing', 'No by-laws in force.');
  const minimum = inForce.parameters.minimum_share_capital;
  if (!minimum) throw problem(409, 'member.bylaw_parameter_missing', 'No minimum share capital.');
  if (Number(terms.minimumPaid) < Number(minimum.amount)) {
    throw refuse('minimum_below_bylaws', 'The minimum is below what the by-laws require.');
  }
}

const approvedOf = (access: AccessContext, productId: string) =>
  versionsOf(access, productId).find((version) => version.status === 'APPROVED');

async function propose(context: RouteContext): Promise<void> {
  const raw = await readBody(context.req);
  const terms = termsOf(raw);
  const access = writer(context, 'share_product.propose');
  sendIdempotentWith(context, raw, () => {
    const product = findProduct(access, context.params.share_product_id);
    requireStartInWindow(access, terms.effectiveFrom);
    requireAdmissible(access, product, terms, approvedOf(access, product.id));
    const versions = versionsOf(access, product.id);
    if (versions.some((version) => version.status === 'PENDING')) {
      throw refuse('version_pending_exists', 'Another version is pending.', 409);
    }
    const version: FakeShareProductVersion = {
      ...terms,
      id: randomUUID(),
      productId: product.id,
      versionNumber: Math.max(0, ...versions.map((row) => row.versionNumber)) + 1,
      status: 'PENDING',
      effectiveTo: null,
      proposedBy: access.claims.userId,
      proposedAt: new Date().toISOString(),
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      rowVersion: 0,
    };
    access.state.shareProductVersions = [...(access.state.shareProductVersions ?? []), version];
    return { status: 201, body: versionWire(version, product.currencyCode) };
  });
}

type Verb = 'approve' | 'reject' | 'withdraw';
const OUTCOMES = { approve: 'APPROVED', reject: 'REJECTED', withdraw: 'WITHDRAWN' } as const;

/** One decision. The proposer withdraws, never rejects, and approves only with the switch off. */
function decision(verb: Verb) {
  return async (context: RouteContext): Promise<void> => {
    const raw = await readBody(context.req);
    const reason =
      verb === 'reject'
        ? stringField(objectBody(raw, ['reason']), 'reason', { required: false })
        : null;
    const access = writer(
      context,
      verb === 'withdraw' ? 'share_product.propose' : 'share_product.approve',
    );
    sendIdempotentWith(context, raw ?? {}, () => {
      if (verb === 'reject' && (reason === null || reason.trim() === '')) {
        throw refuse('reason_required', 'A reason is required.');
      }
      if (reason !== null && Array.from(reason).length > 500) {
        throw refuse('reason_too_long', 'The reason is longer than 500 characters.');
      }
      const { version, product } = findVersion(access, context.params.share_product_version_id);
      if (version.status !== 'PENDING') {
        throw refuse('version_not_pending', 'The version is not pending.', 409);
      }
      const isProposer = version.proposedBy === access.claims.userId;
      if (verb === 'withdraw' && !isProposer) {
        throw refuse('version_not_proposer', 'Only the proposer may withdraw it.', 403);
      }
      const needsAnother =
        verb === 'reject' ||
        makerCheckerRequired(
          access.state,
          access.organisation.id,
          'require_maker_checker_for_share_products',
        );
      if (verb !== 'withdraw' && isProposer && needsAnother) {
        throw refuse('version_self_decision', 'The proposer may not decide it.', 403);
      }
      if (verb === 'approve') {
        requireStartInWindow(access, version.effectiveFrom);
        const predecessor = approvedOf(access, product.id);
        requireAdmissible(access, product, version, predecessor);
        if (predecessor) {
          predecessor.status = 'SUPERSEDED';
          predecessor.effectiveTo = shift(version.effectiveFrom, (date) => {
            date.setUTCDate(date.getUTCDate() - 1);
          });
          predecessor.rowVersion += 1;
        }
      }
      Object.assign(version, {
        status: OUTCOMES[verb],
        decidedBy: access.claims.userId,
        decidedAt: new Date().toISOString(),
        decisionReason: reason,
        rowVersion: version.rowVersion + 1,
      });
      return { status: 200, body: versionWire(version, product.currencyCode) };
    });
  };
}

export const shareProductRoutes: Route[] = [
  route('GET', PRODUCTS, (context) => {
    const rows = productsOf(reader(context)).sort((a, b) => a.code.localeCompare(b.code));
    sendJson(context.res, 200, pageOf(rows.map(productWire), context.query));
  }),
  route('POST', PRODUCTS, create),
  route('GET', `${PRODUCTS}/:share_product_id`, (context) => {
    const access = reader(context);
    sendJson(context.res, 200, productWire(findProduct(access, context.params.share_product_id)));
  }),
  route('GET', `${PRODUCTS}/:share_product_id/versions`, (context) => {
    const access = reader(context);
    const product = findProduct(access, context.params.share_product_id);
    const rows = versionsOf(access, product.id)
      .sort((a, b) => b.versionNumber - a.versionNumber)
      .map((version) => versionWire(version, product.currencyCode));
    sendJson(context.res, 200, pageOf(rows, context.query));
  }),
  route('POST', `${PRODUCTS}/:share_product_id/versions`, propose),
  route('GET', `${VERSIONS}/:share_product_version_id`, (context) => {
    const { version, product } = findVersion(
      reader(context),
      context.params.share_product_version_id,
    );
    sendJson(context.res, 200, versionWire(version, product.currencyCode));
  }),
  route('POST', `${VERSIONS}/:share_product_version_id/approve`, decision('approve')),
  route('POST', `${VERSIONS}/:share_product_version_id/reject`, decision('reject')),
  route('POST', `${VERSIONS}/:share_product_version_id/withdraw`, decision('withdraw')),
];
