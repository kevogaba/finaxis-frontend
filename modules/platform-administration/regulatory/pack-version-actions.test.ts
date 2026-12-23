import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

const { apiPostMock, apiPatchMock } = vi.hoisted(() => ({
  apiPostMock: vi.fn(),
  apiPatchMock: vi.fn(),
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (...args: unknown[]) => apiPostMock(...args) as unknown,
  apiPatch: (...args: unknown[]) => apiPatchMock(...args) as unknown,
}));

// The redirect is the success path: it must escape the runner, as it does in production.
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));

// A stand-in for runServerAction: it parses the form with the action's schema and maps a refusal the
// way the real runner does (a code and a request reference), letting the redirect escape.
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: async (
    schema: z.ZodType,
    formData: FormData,
    run: (input: unknown) => Promise<unknown>,
  ) => {
    const parsed = schema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) {
      return {
        ok: false,
        formError: 'Check the highlighted fields and try again.',
        fieldErrors: {},
        code: 'validation_failed',
        requestId: null,
      };
    }
    try {
      await run(parsed.data);
      return { ok: true };
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('redirect:')) throw error;
      const refusal = error as { code?: string; message?: string };
      return {
        ok: false,
        formError: refusal.message ?? 'Refused.',
        fieldErrors: {},
        code: refusal.code ?? null,
        requestId: 'req-1',
      };
    }
  },
}));

const actions = await import('./pack-version-actions');

const PACK = '18000000-0000-4000-8000-000000000004';
const VERSION = '18100000-0000-4000-8000-000000000401';
const NEW_VERSION = '18100000-0000-4000-8000-000000000499';
const KEY = '5f0c8e3a-1b2d-4c6e-9f70-8a9b0c1d2e3f';
const PATH = `/api/v1/platform/regulatory-packs/${PACK}/versions/${VERSION}`;
const RECORD = `/platform-admin/regulatory-packs/${PACK}/versions/${VERSION}`;

const PARAMETERS = [
  {
    parameter_key: 'min_ratio',
    value_type: 'PERCENT',
    value: '15',
    source_citation: 'GN 675 of 2019, reg 46(1)',
  },
];

function formOf(fields: Record<string, string>): FormData {
  const formData = new FormData();
  formData.set('idempotencyKey', KEY);
  formData.set('packId', PACK);
  for (const [name, value] of Object.entries(fields)) formData.set(name, value);
  return formData;
}

/** Runs an action and reports the redirect target it throws, or the result it returns. */
async function outcomeOf(run: () => Promise<unknown>): Promise<unknown> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('redirect:')) {
      return { redirect: error.message.slice('redirect:'.length) };
    }
    throw error;
  }
}

describe('proposePackVersion', () => {
  beforeEach(() => {
    apiPostMock.mockReset();
  });

  it('posts the dd-MM-yyyy start, the summary and the parameters with the minted key, then opens the version', async () => {
    apiPostMock.mockResolvedValue({ id: NEW_VERSION });

    const outcome = await outcomeOf(() =>
      actions.proposePackVersion(
        null,
        formOf({
          effectiveFrom: '2027-01-01',
          changeSummary: 'Liquidity update',
          parameters: JSON.stringify(PARAMETERS),
        }),
      ),
    );

    expect(apiPostMock).toHaveBeenCalledExactlyOnceWith(
      `/api/v1/platform/regulatory-packs/${PACK}/versions`,
      {
        effective_from: '01-01-2027',
        change_summary: 'Liquidity update',
        parameters: PARAMETERS,
      },
      KEY,
    );
    expect(outcome).toEqual({
      redirect: `/platform-admin/regulatory-packs/${PACK}/versions/${NEW_VERSION}`,
    });
  });

  it('maps a start-date refusal to its field and the summary refusal to its field', async () => {
    apiPostMock.mockRejectedValueOnce(
      Object.assign(new Error('The start must fall after today.'), {
        code: 'regulatory.pack_version_effective_from_not_future',
      }),
    );
    const start = await actions.proposePackVersion(
      null,
      formOf({
        effectiveFrom: '2027-01-01',
        changeSummary: 'x',
        parameters: JSON.stringify(PARAMETERS),
      }),
    );
    expect(start).toMatchObject({
      ok: false,
      code: 'regulatory.pack_version_effective_from_not_future',
      fieldErrors: { effectiveFrom: 'The start must fall after today.' },
    });

    apiPostMock.mockRejectedValueOnce(
      Object.assign(new Error('The summary is too long.'), {
        code: 'regulatory.pack_version_change_summary_invalid',
      }),
    );
    const summary = await actions.proposePackVersion(
      null,
      formOf({
        effectiveFrom: '2027-01-01',
        changeSummary: 'x',
        parameters: JSON.stringify(PARAMETERS),
      }),
    );
    expect(summary).toMatchObject({
      fieldErrors: { changeSummary: 'The summary is too long.' },
    });
  });

  it('leaves a refusal that names no field on the form, and posts nothing for a bad parameter set', async () => {
    apiPostMock.mockRejectedValueOnce(
      Object.assign(new Error('Too many parameters.'), {
        code: 'regulatory.pack_version_too_many_parameters',
      }),
    );
    const refused = await actions.proposePackVersion(
      null,
      formOf({
        effectiveFrom: '2027-01-01',
        changeSummary: 'x',
        parameters: JSON.stringify(PARAMETERS),
      }),
    );
    expect(refused).toMatchObject({ fieldErrors: {}, formError: 'Too many parameters.' });

    apiPostMock.mockClear();
    const invalid = await actions.proposePackVersion(
      null,
      formOf({ effectiveFrom: '2027-01-01', changeSummary: 'x', parameters: '[]' }),
    );
    expect(invalid).toMatchObject({ ok: false, code: 'validation_failed' });
    expect(apiPostMock).not.toHaveBeenCalled();
  });
});

describe('amendPackVersion', () => {
  beforeEach(() => {
    apiPatchMock.mockReset();
  });

  it('patches the version with its parameters only and the minted key, then opens the version', async () => {
    apiPatchMock.mockResolvedValue({});

    const outcome = await outcomeOf(() =>
      actions.amendPackVersion(
        null,
        formOf({ versionId: VERSION, parameters: JSON.stringify(PARAMETERS) }),
      ),
    );

    expect(apiPatchMock).toHaveBeenCalledExactlyOnceWith(PATH, { parameters: PARAMETERS }, KEY);
    expect(outcome).toEqual({ redirect: RECORD });
  });
});

describe('the decision actions', () => {
  beforeEach(() => {
    apiPostMock.mockReset();
    apiPostMock.mockResolvedValue({});
  });

  it('submits a draft with an empty body and the minted key', async () => {
    const result = await actions.submitPackVersion(null, formOf({ versionId: VERSION }));

    expect(result).toEqual({ ok: true });
    expect(apiPostMock).toHaveBeenCalledExactlyOnceWith(`${PATH}/submit`, {}, KEY);
  });

  it('approves a version with an empty body and the minted key', async () => {
    const result = await actions.approvePackVersion(null, formOf({ versionId: VERSION }));

    expect(result).toEqual({ ok: true });
    expect(apiPostMock).toHaveBeenCalledExactlyOnceWith(`${PATH}/approve`, {}, KEY);
  });

  it.each([
    ['withdraw', actions.withdrawPackVersion],
    ['return', actions.returnPackVersion],
    ['reject', actions.rejectPackVersion],
  ] as const)('%s sends the trimmed reason and the minted key', async (verb, action) => {
    const result = await action(null, formOf({ versionId: VERSION, reason: '  needs a source  ' }));

    expect(result).toEqual({ ok: true });
    expect(apiPostMock).toHaveBeenCalledExactlyOnceWith(
      `${PATH}/${verb}`,
      { reason: 'needs a source' },
      KEY,
    );
  });

  it.each([
    ['withdraw', actions.withdrawPackVersion],
    ['return', actions.returnPackVersion],
    ['reject', actions.rejectPackVersion],
  ] as const)('%s refuses a blank reason before it posts', async (_verb, action) => {
    const result = await action(null, formOf({ versionId: VERSION, reason: '   ' }));

    expect(result).toMatchObject({ ok: false, code: 'validation_failed' });
    expect(apiPostMock).not.toHaveBeenCalled();
  });

  it('forwards a refusal of the platform as its code, not its text', async () => {
    apiPostMock.mockRejectedValueOnce(
      Object.assign(new Error('checker_is_author'), {
        code: 'regulatory.pack_version_checker_is_author',
      }),
    );

    const result = await actions.approvePackVersion(null, formOf({ versionId: VERSION }));

    expect(result).toMatchObject({
      ok: false,
      code: 'regulatory.pack_version_checker_is_author',
      requestId: 'req-1',
    });
  });
});
