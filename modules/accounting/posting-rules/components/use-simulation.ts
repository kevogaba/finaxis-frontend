import { startTransition, useActionState, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import type { SimulationState } from '../simulation';

type RunSimulation = (
  previous: SimulationState | null,
  formData: FormData,
) => Promise<SimulationState>;

/**
 * Runs a preview or a dry run, and remembers which values its answer is for. Nothing is written, so
 * unlike a mutation every run mints its own key: a repeated one would replay the earlier answer.
 */
export function useSimulation(run: RunSimulation) {
  const [ranWith, setRanWith] = useState<string | null>(null);
  const [state, dispatch, pending] = useActionState<SimulationState | null, FormData>(
    async (previous, formData) => {
      try {
        return await run(previous, formData);
      } catch (caught) {
        unstable_rethrow(caught);
        return {
          ok: false,
          formError: "We couldn't reach the platform. Nothing was posted, so you can try again.",
          fieldErrors: {},
          code: 'network_error',
          requestId: null,
        };
      }
    },
    null,
  );
  /** `values` is the watched form as text, so it compares with the same text later. */
  const start = (formData: FormData, values: string) => {
    formData.set('idempotencyKey', crypto.randomUUID());
    setRanWith(values);
    startTransition(() => {
      dispatch(formData);
    });
  };
  return { state, pending, ranWith, start };
}
