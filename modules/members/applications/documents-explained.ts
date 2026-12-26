import type { Explained } from './draft-input';

/** What the platform and its document store refuse about a file. */
export const DOCUMENTS_EXPLAINED: readonly Explained[] = [
  [
    'document_store.unavailable',
    "Files can't be saved or removed right now. Nothing changed. Try again in a few minutes.",
  ],
  [
    'document_store.content_mismatch',
    "This file isn't what its name says it is. Nothing was saved.",
    { file: 'Choose a JPEG, PNG or PDF file.' },
  ],
  [
    'document_store.type_not_allowed',
    "This kind of file can't be kept. Nothing was saved.",
    { file: 'Choose a JPEG, PNG or PDF file.' },
  ],
  [
    'document_store.empty',
    'This file is empty. Nothing was saved.',
    { file: 'Choose another file.' },
  ],
  [
    'request_body_too_large',
    'This file is too large. Nothing was saved.',
    { file: 'Choose a file of at most 5 MB.' },
  ],
  [
    'member.document_limit_reached',
    'There are five documents of this type already. Remove one to add another.',
    { documentType: 'Choose another type, or remove one first.' },
  ],
  [
    'member.document_expiry_invalid',
    "The last day isn't a date that can be kept.",
    { expiresOn: 'Enter another date.' },
  ],
  [
    'member.payment_reference_invalid',
    "The payment reference can't be kept as it is.",
    { paymentReference: 'Use letters, digits and ordinary signs only.' },
  ],
  [
    'idempotency_key_reused',
    'Your first try was saved. Look for it under Documents before you add another.',
  ],
];
