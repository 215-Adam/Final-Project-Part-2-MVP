/**
 * Client-side form validation. Mirrors api/_lib/validation.js so users get
 * instant feedback; the server re-validates everything.
 */

const EMAIL_PATTERN = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;
const NAME_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M} '.-]*$/u;

/**
 * @param {{ email: string, password: string }} values
 * @returns {Record<string, string>}
 */
export function validateLoginForm({ email, password }) {
  /** @type {Record<string, string>} */
  const errors = {};
  if (!email.trim()) errors.email = 'Email is required';
  else if (!EMAIL_PATTERN.test(email.trim())) errors.email = 'Enter a valid email address';
  if (!password) errors.password = 'Password is required';
  return errors;
}

/**
 * @param {{ name: string, email: string, password: string, confirmPassword: string, role: string }} values
 * @returns {Record<string, string>}
 */
export function validateRegisterForm({ name, email, password, confirmPassword, role }) {
  /** @type {Record<string, string>} */
  const errors = {};
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 50) errors.name = 'Name must be 2–50 characters';
  else if (!NAME_PATTERN.test(trimmed)) {
    errors.name = 'Name can only contain letters, spaces, apostrophes, periods and hyphens';
  }

  if (!EMAIL_PATTERN.test(email.trim())) errors.email = 'Enter a valid email address';

  if (password.length < 8 || password.length > 128) errors.password = 'Password must be 8–128 characters';
  else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.password = 'Password must include at least one letter and one number';
  }

  if (confirmPassword !== password) errors.confirmPassword = 'Passwords do not match';
  if (role !== 'member' && role !== 'coach') errors.role = 'Choose member or coach';
  return errors;
}

/** Password strength 0–4 for the meter on the sign-up form. */
export function passwordStrength(password) {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1;
  return score;
}
