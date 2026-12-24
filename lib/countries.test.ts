import { describe, expect, it } from 'vitest';
import { countryLabel, countryName, countryOptions, withCurrent } from './countries';

describe('countries', () => {
  it('names a country, and leaves a code it does not know as it is', () => {
    expect(countryName('KE')).toBe('Kenya');
    expect(countryName('nope!')).toBe('nope!');
    expect(countryLabel('TZ')).toBe('TZ · Tanzania');
  });

  it('lists each country once, by name', () => {
    const options = countryOptions();
    expect(options).toContainEqual({ value: 'KE', label: 'Kenya' });
    expect(new Set(options.map(({ label }) => label)).size).toBe(options.length);
    expect(options.map(({ value }) => value)).not.toContain('UK');
  });

  it('keeps a stored value the list does not have', () => {
    const options = [{ value: 'KE', label: 'Kenya' }];
    expect(withCurrent(options, 'DD')).toEqual([{ value: 'DD', label: 'DD' }, ...options]);
    expect(withCurrent(options, 'KE')).toEqual(options);
    expect(withCurrent(options, undefined)).toEqual(options);
  });
});
