import { describe, expect, it } from 'vitest';
import { messageFormSchema, type MessageFormValues } from './message-template-form-rules';

const NAMES = ['member_name', 'society_name'];
const EMAIL = {
  channel: 'EMAIL',
  placeholders: [...NAMES, 'member_number'],
  requiredPlaceholders: [] as string[],
};
const SMS = {
  channel: 'SMS',
  placeholders: [...NAMES, 'code'],
  requiredPlaceholders: ['code'],
};
const values = (over: Partial<MessageFormValues> = {}): MessageFormValues => ({
  subject: 'Welcome',
  body: 'Dear {member_name},\n\nYour number is {member_number}.',
  active: true,
  ...over,
});
const problems = (message: typeof EMAIL, over: Partial<MessageFormValues>) => {
  const parsed = messageFormSchema(message).safeParse(values(over));
  return parsed.success
    ? {}
    : Object.fromEntries(parsed.error.issues.map(({ path, message: m }) => [path.join('.'), m]));
};

describe('messageFormSchema', () => {
  it('takes an email of one subject line and a text of several', () => {
    expect(problems(EMAIL, {})).toEqual({});
    expect(problems(SMS, { subject: '', body: 'Your code is {code}.' })).toEqual({});
  });

  it('asks an email for its subject, of one line and 200 characters', () => {
    expect(problems(EMAIL, { subject: ' ' })).toEqual({ subject: 'Enter the subject.' });
    expect(problems(EMAIL, { subject: 'a'.repeat(201) })).toEqual({
      subject: 'Use at most 200 characters.',
    });
    expect(Object.keys(problems(EMAIL, { subject: 'One\u2028two' }))).toEqual(['subject']);
  });

  it('bounds the text, counting an SMS as people do', () => {
    expect(problems(EMAIL, { body: ' \n ' })).toEqual({ body: 'Enter the message.' });
    expect(problems(EMAIL, { body: 'a'.repeat(4001) })).toEqual({
      body: 'Use at most 4,000 characters.',
    });
    const code = '{code}';
    expect(problems(SMS, { subject: '', body: code + '😀'.repeat(474) })).toEqual({});
    expect(problems(SMS, { subject: '', body: code + '😀'.repeat(475) })).toEqual({
      body: 'Use at most 480 characters.',
    });
    expect(Object.keys(problems(EMAIL, { body: 'a\tb' }))).toEqual(['body']);
  });

  it('names a placeholder the message can’t fill, in either text', () => {
    expect(problems(EMAIL, { body: 'Pay by {due_date}.' })).toEqual({
      body: '{due_date} can’t be used in this message.',
    });
    expect(problems(EMAIL, { subject: 'For {name}' })).toEqual({
      subject: '{name} can’t be used in this message.',
    });
  });

  it('refuses a brace that belongs to no placeholder', () => {
    for (const body of ['Dear {member name}', 'Dear {member_name', '{{member_name}}', 'a } b']) {
      expect(problems(EMAIL, { body })).toEqual({
        body: 'Use { and } only around a placeholder, as in {member_name}.',
      });
    }
  });

  it('keeps the code in the message that is about it', () => {
    expect(problems(SMS, { subject: '', body: 'Dear {member_name}' })).toEqual({
      body: 'Include {code}: the message is sent to give it.',
    });
  });
});
