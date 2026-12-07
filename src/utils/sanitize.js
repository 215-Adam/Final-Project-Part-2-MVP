/**
 * Sanitizing user-entered text before it is stored.
 *
 * React already escapes text it renders, which is the main XSS defence in this
 * app (and GymLog never uses dangerouslySetInnerHTML). These helpers add a
 * second layer: stored values are plain, bounded text with no markup or
 * control characters, so they stay safe even if a future feature renders them
 * somewhere React doesn't escape (an email, a CSV export, a server template).
 */

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * Trims, collapses whitespace, removes control characters and angle brackets,
 * and caps the length.
 * @param {unknown} value
 * @param {number} [maxLength]
 */
export function sanitizeText(value, maxLength = 60) {
  if (typeof value !== 'string') return '';
  return value
    .replace(CONTROL_CHARS, '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Only allows http(s) URLs (blocks `javascript:` and `data:` links), used for
 * image URLs that come from the external API.
 * @param {unknown} value
 * @returns {string | null}
 */
export function safeUrl(value) {
  if (typeof value !== 'string' || !value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

/** Parses a number from a form input and clamps it to a sensible range. */
export function clampNumber(value, { min = 0, max = 10000 } = {}) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.min(Math.max(number, min), max);
}

/**
 * Only follow post-login redirects to paths inside this app. Blocks open
 * redirects such as `//evil.com` or `https://evil.com` smuggled into state.
 * @param {unknown} path
 */
export function safeRedirect(path, fallback = '/workouts') {
  return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') && !path.includes('\\')
    ? path
    : fallback;
}
