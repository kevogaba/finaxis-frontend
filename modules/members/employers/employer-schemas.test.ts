import { describe, expect, it } from 'vitest';
import { changeFormSchema, registerFormSchema } from './employer-schemas';

const VALUES = { code: 'tea-01', name: '  Sample Tea Factory ', checkOffCode: 'tf / 100' };
const messages = (values: Partial<typeof VALUES>) =>
  registerFormSchema
    .safeParse({ ...VALUES, ...values })
    .error?.issues.map(({ path, message }) => [path.join('.'), message]) ?? [];

describe('registerFormSchema', () => {
  it('keeps codes as the platform does: capitals, no spaces', () => {
    expect(registerFormSchema.parse(VALUES)).toEqual({
      code: 'TEA-01',
      name: 'Sample Tea Factory',
      checkOffCode: 'TF/100',
    });
    expect(registerFormSchema.parse({ ...VALUES, checkOffCode: '  ' }).checkOffCode).toBe('');
  });

  it('asks for the code and the name', () => {
    expect(messages({ code: ' ', name: ' ' })).toEqual([
      ['code', "Enter the employer's code."],
      ['name', "Enter the employer's name."],
    ]);
  });

  it.each(['TEA_01', '--', 'Té-1'])('refuses %s as a code', (code) => {
    const problem = "Use letters, digits, '/', '.' and '-', with at least one letter or digit.";
    expect(messages({ code })).toEqual([['code', problem]]);
    expect(messages({ checkOffCode: code })).toEqual([['checkOffCode', problem]]);
  });

  it('keeps to the platform’s lengths', () => {
    expect(messages({ code: 'A'.repeat(41), name: 'n'.repeat(201) })).toEqual([
      ['code', 'Keep the code to 40 characters.'],
      ['name', 'Keep the name to 200 characters.'],
    ]);
  });
});

describe('changeFormSchema', () => {
  it('has no code: it never changes', () => {
    expect(changeFormSchema.parse(VALUES)).toEqual({
      name: 'Sample Tea Factory',
      checkOffCode: 'TF/100',
    });
  });
});
