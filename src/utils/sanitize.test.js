import { describe, expect, it } from 'vitest';
import { clampNumber, safeRedirect, safeUrl, sanitizeText } from './sanitize';
import { passwordStrength, validateLoginForm, validateRegisterForm } from './validation';

describe('sanitizeText', () => {
  it('strips angle brackets and control characters, collapses whitespace, and trims', () => {
    expect(sanitizeText('  <script>alert(1)</script>\u0000 Push\n\tDay  ')).toBe('scriptalert(1)/script Push Day');
  });

  it('caps the length and handles non-strings', () => {
    expect(sanitizeText('a'.repeat(100), 10)).toHaveLength(10);
    expect(sanitizeText(undefined)).toBe('');
    expect(sanitizeText(42)).toBe('');
  });
});

describe('safeUrl', () => {
  it('allows http(s) and blocks dangerous or invalid URLs', () => {
    expect(safeUrl('https://wger.de/a.png')).toBe('https://wger.de/a.png');
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('data:text/html,hi')).toBeNull();
    expect(safeUrl('not a url')).toBeNull();
    expect(safeUrl(null)).toBeNull();
  });
});

describe('safeRedirect', () => {
  it('only allows same-app paths', () => {
    expect(safeRedirect('/coach')).toBe('/coach');
    expect(safeRedirect('//evil.com')).toBe('/workouts');
    expect(safeRedirect('https://evil.com')).toBe('/workouts');
    expect(safeRedirect('/\\evil.com')).toBe('/workouts');
    expect(safeRedirect(undefined)).toBe('/workouts');
  });
});

describe('clampNumber', () => {
  it('clamps to a range and treats junk as 0', () => {
    expect(clampNumber('12.5')).toBe(12.5);
    expect(clampNumber('-5')).toBe(0);
    expect(clampNumber('999999', { max: 1000 })).toBe(1000);
    expect(clampNumber('abc')).toBe(0);
    expect(clampNumber('Infinity')).toBe(0);
  });
});

describe('form validation', () => {
  const valid = { name: 'Tess Trainee', email: 'tess@gymlog.test', password: 'Lifting2026', confirmPassword: 'Lifting2026', role: 'member' };

  it('accepts a valid registration', () => {
    expect(validateRegisterForm(valid)).toEqual({});
  });

  it('flags every invalid field with a message', () => {
    const errors = validateRegisterForm({ name: '<b>', email: 'nope', password: 'short', confirmPassword: 'x', role: 'admin' });
    expect(Object.keys(errors).sort()).toEqual(['confirmPassword', 'email', 'name', 'password', 'role']);
  });

  it('requires a letter and a number in passwords', () => {
    expect(validateRegisterForm({ ...valid, password: 'abcdefgh', confirmPassword: 'abcdefgh' }).password).toMatch(/letter and one number/);
    expect(validateRegisterForm({ ...valid, password: '12345678', confirmPassword: '12345678' }).password).toMatch(/letter and one number/);
  });

  it('validates login fields', () => {
    expect(validateLoginForm({ email: '', password: '' })).toEqual({ email: 'Email is required', password: 'Password is required' });
    expect(validateLoginForm({ email: 'bad', password: 'x' })).toEqual({ email: 'Enter a valid email address' });
    expect(validateLoginForm({ email: 'a@b.co', password: 'x' })).toEqual({});
  });

  it('scores password strength', () => {
    expect(passwordStrength('')).toBe(0);
    expect(passwordStrength('abcdefgh')).toBe(1);
    expect(passwordStrength('Abcdefghijkl')).toBe(3);
    expect(passwordStrength('Abcdefghij1!')).toBe(4);
  });
});
