import { jwtVerify, SignJWT } from 'jose';
import { getJwtSecret, tokenTtlSeconds } from './config.js';

const ISSUER = 'gymlog';
const AUDIENCE = 'gymlog-web';

/**
 * Signs an HS256 JWT for a user. The token carries only what the UI needs
 * (email as subject, name, role) — never the password hash.
 * @param {{ email: string, name: string, role: string }} user
 */
export async function createToken(user) {
  const ttl = tokenTtlSeconds();
  const now = Math.floor(Date.now() / 1000);
  const token = await new SignJWT({ name: user.name, role: user.role })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(user.email)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt(now)
    .setExpirationTime(now + ttl)
    .sign(getJwtSecret());
  return { token, expiresAt: (now + ttl) * 1000, maxAge: ttl };
}

/**
 * Verifies signature, algorithm, issuer, audience and expiry.
 * Returns the user and expiry, or null for any invalid/expired token.
 */
export async function verifyToken(token) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getJwtSecret(), {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ['HS256'],
    });
    if (typeof payload.sub !== 'string' || (payload.role !== 'member' && payload.role !== 'coach')) {
      return null;
    }
    return {
      user: { email: payload.sub, name: String(payload.name || ''), role: payload.role },
      expiresAt: Number(payload.exp) * 1000,
    };
  } catch (error) {
    // A misconfigured secret is a server error, not a bad token.
    if (error && error.status === 500) throw error;
    return null;
  }
}
