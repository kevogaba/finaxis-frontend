'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, startInput, type Explained } from '@/modules/members/applications/draft-input';
import { layoutBody, layoutFormSchema } from './file-layout-form';
import { layoutPath } from './file-layout-rules';

const PROFILES = '/api/v1/tenant/payment-file-profiles';

const CREATE_EXPLAINED: readonly Explained[] = [
  [
    'payments.file_profile_code_taken',
    'Another file layout has this code.',
    { code: 'Another file layout has this code.' },
  ],
  [
    'payments.file_profile_layout_invalid',
    "This layout wasn't accepted. Check the columns, and how dates and amounts are written.",
  ],
  ['payments.code_invalid', "The code wasn't accepted.", { code: 'Choose another code.' }],
  ['payments.name_invalid', "The name wasn't accepted.", { name: 'Choose another name.' }],
  [
    'idempotency_key_reused',
    'Your first try was saved, without what you changed since. Look for it under File layouts.',
  ],
];

const RETIRE_EXPLAINED: readonly Explained[] = [
  ['payments.file_profile_retired', 'This layout was already retired. Reload the page.'],
  [
    'payments.file_profile_in_use',
    'A bank account or float still uses this layout. Give it another layout first.',
  ],
];

/** Creates a layout, which never changes afterwards. Its record opens. */
export async function createFileLayout(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(startInput(layoutFormSchema), formData, async (input) => {
      const created = z
        .object({ id: uuidSchema })
        .parse(await apiPost(PROFILES, layoutBody(input.values), input.idempotencyKey));
      redirect(layoutPath(created.id));
    }),
    CREATE_EXPLAINED,
  );
}

const retireInput = z.object({ idempotencyKey: z.uuid(), layoutId: uuidSchema });

/** Retires a layout nothing uses. */
export async function retireFileLayout(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(retireInput, formData, (input) =>
      apiPost(`${PROFILES}/${input.layoutId}/retire`, {}, input.idempotencyKey),
    ),
    RETIRE_EXPLAINED,
  );
}
