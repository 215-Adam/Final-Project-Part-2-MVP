/**
 * Input validation shared by the API. The frontend runs the same rules
 * (src/utils/validation.js) for instant feedback, but the server is the
 * source of truth — never trust the client.
 */

const EMAIL_PATTERN = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;
// Letters (any language), spaces, apostrophes, periods and hyphens only.
// Blocks angle brackets, quotes and other characters used in HTML/script injection.
const NAME_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M} '.-]*$/u;

export function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

/** @returns {Record<string, string>} field → message, empty when valid */
export function validateRegistration({ name, email, password, role }) {
  /** @type {Record<string, string>} */
  const errors = {};
  const trimmedName = typeof name === 'string' ? name.trim() : '';
  if (trimmedName.length < 2 || trimmedName.length > 50) {
    errors.name = 'Name must be 2–50 characters';
  } else if (!NAME_PATTERN.test(trimmedName)) {
    errors.name = 'Name can only contain letters, spaces, apostrophes, periods and hyphens';
  }

  const normalizedEmail = normalizeEmail(email);
  if (!EMAIL_PATTERN.test(normalizedEmail) || normalizedEmail.length > 254) {
    errors.email = 'Enter a valid email address';
  }

  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    errors.password = 'Password must be 8–128 characters';
  } else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.password = 'Password must include at least one letter and one number';
  }

  if (role !== 'member' && role !== 'coach') {
    errors.role = 'Choose member or coach';
  }
  return errors;
}

export function validateLogin({ email, password }) {
  /** @type {Record<string, string>} */
  const errors = {};
  if (!normalizeEmail(email)) errors.email = 'Email is required';
  if (typeof password !== 'string' || !password) errors.password = 'Password is required';
  else if (password.length > 128) errors.password = 'Password is too long';
  return errors;
}
