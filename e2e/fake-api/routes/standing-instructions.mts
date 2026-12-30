import { randomUUID } from 'node:crypto';
import { mutationVisibility, requireContext, requireTenantContext } from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeDepositAccount, FakeStandingInstruction } from '../state.mts';
import {
  BOSA,
  businessDay,
  fitting,
  productOf,
  refuse,
  SAVINGS,
  seen,
  visibleAccount,
} from './deposit-accounts.mts';
import { invalidParameter } from './members.mts';
import { outlookOf, unseen } from './savings-withdrawals.mts';
import { cents } from './share-accounts.mts';

/**
 * What members want moved from their savings again and again (platform #597,
 * `StandingInstructionController`).
 *
 * Not modelled: the job that carries them out when a day ends. A scenario states what became of them.
 */

const ACCOUNT = '/api/v1/deposits/savings-accounts/:account_id/standing-instructions';
const TERM_TYPES = ['FIXED', 'CALL'];
const MONTHS = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 } as const;
const OBLIGATIONS = ['FEE', 'LOAN', 'SHARES'] as const;
const MOST_RETRIES = 5;

const oneOf = <T extends string>(value: unknown, values: readonly T[]): T => {
  const found = values.find((each) => each === value);
  if (!found) throw problem(400, 'validation_failed', 'Validation failed.');
  return found;
};
/** An ISO day of a wire `dd-MM-yyyy`. */
const isoOf = (value: unknown): string => {
  const [day, month, year] = typeof value === 'string' ? value.split('-') : [];
  if (!day || !month || !year) throw problem(400, 'validation_failed', 'Validation failed.');
  return `${year}-${month}-${day}`;
};

/** `InstructionFrequency.nextAfter`: each day is counted from the start. */
function nextAfter(instruction: FakeStandingInstruction, today: string): string | null {
  const { startsOn, endsOn, frequency } = instruction;
  const [year = 0, month = 1, day = 1] = startsOn.split('-').map(Number);
  for (let step = 0; ; step += 1) {
    let next: Date;
    if (frequency === 'WEEKLY') next = new Date(Date.UTC(year, month - 1, day + 7 * step));
    else {
      const at = month + MONTHS[frequency] * step;
      const last = new Date(Date.UTC(year, at, 0)).getUTCDate();
      next = new Date(Date.UTC(year, at - 1, Math.min(day, last)));
    }
    const iso = next.toISOString().slice(0, 10);
    if (iso > today) return endsOn !== null && iso > endsOn ? null : iso;
  }
}

function wire(one: FakeStandingInstruction) {
  const day = (iso: string | null) => (iso === null ? null : wireOfIso(iso));
  return {
    ...{ id: one.id, savings_account_id: one.accountId, kind: one.kind, amount: one.amount },
    target: {
      ...{ type: one.target, account_id: one.toAccountId, obligation: one.obligation },
      signed_by: one.signedBy,
    },
    frequency: one.frequency,
    ...{ given_on: day(one.givenOn), starts_on: day(one.startsOn), ends_on: day(one.endsOn) },
    ...{ next_run_on: day(one.nextRunOn), retries: one.retries, status: one.status },
    row_version: 0,
  };
}

const of = (context: RouteContext, accountId: string) =>
  (context.state.standingInstructions ?? []).filter((one) => one.accountId === accountId);

function list(context: RouteContext): void {
  const { account } = visibleAccount(context, SAVINGS);
  const page = pageOf([...of(context, account.id)].reverse(), context.query);
  sendJson(context.res, 200, { ...page, items: page.items.map(wire) });
}

const named = (context: RouteContext, accountId: string) =>
  of(context, accountId).find(({ id }) => id === context.params.instruction_id);

function runs(context: RouteContext): void {
  const { account } = visibleAccount(context, SAVINGS);
  const one = named(context, account.id);
  if (!one) throw problem(404, 'resource_not_found', 'Not found.');
  const page = pageOf(
    [...one.runs].sort((a, b) => b.dueOn.localeCompare(a.dueOn)),
    context.query,
  );
  sendJson(context.res, 200, {
    ...page,
    items: page.items.map((run) => ({
      ...{ id: run.id, due_on: wireOfIso(run.dueOn), status: run.status },
      ...{ attempts: run.attempts, attempted_on: wireOfIso(run.attemptedOn) },
      ...{ failure_code: run.failureCode, movement_id: null },
    })),
  });
}

function allowed(context: RouteContext, access: AccessContext, code: string): FakeDepositAccount {
  const visibility = mutationVisibility(access, code);
  const account = seen(context, SAVINGS, access.organisation.id, visibility).find(
    ({ id }) => id === context.params.account_id,
  );
  if (!account) throw unseen(visibility);
  return account;
}

const act =
  (
    status: 200 | 201,
    perform: (
      context: RouteContext,
      access: AccessContext,
      account: FakeDepositAccount,
      raw: unknown,
    ) => FakeStandingInstruction,
  ) =>
  async (context: RouteContext): Promise<void> => {
    const access = requireContext(context);
    requireTenantContext(access);
    if (!UUID.test(context.params.account_id ?? '')) throw invalidParameter('account_id');
    const raw = await readBody(context.req);
    sendIdempotent(
      context,
      raw,
      () => {
        const account = allowed(context, access, SAVINGS.maintain);
        return wire(perform(context, access, account, raw));
      },
      status,
    );
  };

const create = act(201, (context, access, account, raw) => {
  const body = objectBody(raw, [
    ...['kind', 'amount', 'target', 'frequency', 'starts_on', 'ends_on', 'retries'],
  ]);
  const to = objectBody(body.target, ['type', 'account_id', 'obligation', 'signed_by']);
  const target = oneOf(to.type, ['DEPOSIT_ACCOUNT', 'OBLIGATION', 'PAYOUT']);
  allowed(context, access, target === 'PAYOUT' ? 'savings.withdraw' : 'savings.transfer');
  if (account.status === 'CLOSED') throw refuse(409, 'account_closed', 'It is closed.');
  const { state } = context;
  if (TERM_TYPES.includes(productOf(state, account).productType)) {
    throw refuse(409, 'instruction_account_invalid', 'Money does not leave it this way.');
  }
  const amount = fitting(body.amount);
  if (cents(amount) <= 0) throw refuse(422, 'amount_invalid', 'It must be positive.');
  const today = businessDay(state, access);
  const startsOn = isoOf(body.starts_on);
  const endsOn = body.ends_on == null ? null : isoOf(body.ends_on);
  const retries = typeof body.retries === 'number' ? body.retries : 0;
  if (startsOn <= today || (endsOn !== null && endsOn < startsOn) || retries > MOST_RETRIES) {
    throw refuse(422, 'instruction_schedule_invalid', 'It starts after today.');
  }
  const toAccountId = typeof to.account_id === 'string' ? to.account_id : null;
  const signedBy = Array.isArray(to.signed_by) ? to.signed_by.map(String) : [];
  const owns = [SAVINGS, BOSA]
    .flatMap((family) => seen(context, family, access.organisation.id, 'all'))
    .some(
      (each) =>
        each.id === toAccountId &&
        each.id !== account.id &&
        each.memberId === account.memberId &&
        each.status !== 'CLOSED' &&
        !TERM_TYPES.includes(productOf(state, each).productType),
    );
  if (
    (target === 'DEPOSIT_ACCOUNT') !== (toAccountId !== null) ||
    (toAccountId !== null && !owns) ||
    (to.obligation != null && target !== 'OBLIGATION') ||
    (signedBy.length > 0 && target !== 'PAYOUT')
  ) {
    throw refuse(422, 'instruction_target_invalid', 'The money cannot go there.');
  }
  if (target === 'PAYOUT') {
    const { required, signers } = outlookOf(access, account);
    if (required !== null && signers.filter((one) => signedBy.includes(one)).length < required) {
      throw refuse(422, 'signatories_insufficient', 'Too few of the signatories signed.');
    }
  }
  const instruction: FakeStandingInstruction = {
    ...{ id: randomUUID(), accountId: account.id, amount, target, toAccountId, signedBy },
    kind: oneOf(body.kind, ['FIXED_AMOUNT', 'SWEEP_ABOVE']),
    obligation: to.obligation == null ? null : oneOf(to.obligation, OBLIGATIONS),
    frequency: oneOf(body.frequency, ['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY']),
    ...{ givenOn: today, startsOn, endsOn, nextRunOn: startsOn, retries },
    ...{ status: 'ACTIVE', runs: [] },
  };
  (state.standingInstructions ??= []).push(instruction);
  return instruction;
});

/** Pauses, resumes or ends one. */
const move = (to: FakeStandingInstruction['status']) =>
  act(200, (context, access, account) => {
    const one = named(context, account.id);
    if (!one) throw problem(404, 'resource_not_found', 'Not found.');
    const next = to === 'ACTIVE' ? nextAfter(one, businessDay(context.state, access)) : null;
    if (
      one.status === 'ENDED' ||
      (to === 'PAUSED' && one.status !== 'ACTIVE') ||
      (to === 'ACTIVE' && (one.status !== 'PAUSED' || next === null))
    ) {
      throw refuse(409, 'instruction_state_invalid', 'It can’t be done now.');
    }
    for (const run of one.runs) if (run.status === 'RETRYING') run.status = 'FAILED';
    return Object.assign(one, { status: to, nextRunOn: next });
  });

export const standingInstructionRoutes: readonly Route[] = [
  route('GET', ACCOUNT, list),
  route('POST', ACCOUNT, create),
  route('GET', `${ACCOUNT}/:instruction_id/runs`, runs),
  route('POST', `${ACCOUNT}/:instruction_id/pause`, move('PAUSED')),
  route('POST', `${ACCOUNT}/:instruction_id/resume`, move('ACTIVE')),
  route('POST', `${ACCOUNT}/:instruction_id/end`, move('ENDED')),
];
