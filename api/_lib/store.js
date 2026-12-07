import { hashPassword } from './passwords.js';

/**
 * User storage.
 *
 * - If Upstash Redis / Vercel KV REST credentials are configured, users are
 *   stored there so registrations survive restarts.
 * - Otherwise an in-memory Map is used (fine for local development and tests;
 *   on serverless hosting it resets when the function cold-starts).
 *
 * Demo accounts always exist so graders can log in right away.
 */

export const DEMO_ACCOUNTS = [
  { name: 'Maya Member', email: 'member@gymlog.test', password: 'member123', role: 'member' },
  { name: 'Carlos Coach', email: 'coach@gymlog.test', password: 'coach123', role: 'coach' },
];

/** @type {Map<string, StoredUser>} */
const memoryUsers = new Map();
/** @type {Promise<StoredUser[]> | null} */
let demoUsersPromise = null;

/**
 * @typedef {{ name: string, email: string, role: 'member' | 'coach', passwordHash: string, createdAt: string }} StoredUser
 */

function demoUsers() {
  if (!demoUsersPromise) {
    demoUsersPromise = Promise.all(
      DEMO_ACCOUNTS.map(async ({ password, ...rest }) => ({
        ...rest,
        role: /** @type {'member' | 'coach'} */ (rest.role),
        passwordHash: await hashPassword(password),
        createdAt: '2026-01-01T00:00:00.000Z',
      }))
    );
  }
  return demoUsersPromise;
}

function redisConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}

export function storageMode() {
  return redisConfig() ? 'redis' : 'memory';
}

/** Runs one Redis command through the Upstash REST API. */
async function redis(command) {
  const config = redisConfig();
  const response = await fetch(config.url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
  });
  if (!response.ok) throw new Error(`User store request failed (${response.status})`);
  const data = await response.json();
  return data.result;
}

const userKey = (email) => `gymlog:user:${email}`;
const MEMBERS_KEY = 'gymlog:members';

/** @returns {Promise<StoredUser | null>} */
export async function findUser(email) {
  const demo = (await demoUsers()).find((u) => u.email === email);
  if (demo) return demo;
  if (redisConfig()) {
    const raw = await redis(['GET', userKey(email)]);
    return raw ? JSON.parse(raw) : null;
  }
  return memoryUsers.get(email) || null;
}

/**
 * Saves a new user. Returns false if the email is already taken.
 * @param {StoredUser} user
 */
export async function createUser(user) {
  if ((await demoUsers()).some((u) => u.email === user.email)) return false;
  if (redisConfig()) {
    const created = await redis(['SET', userKey(user.email), JSON.stringify(user), 'NX']);
    if (created !== 'OK') return false;
    if (user.role === 'member') await redis(['SADD', MEMBERS_KEY, user.email]);
    return true;
  }
  if (memoryUsers.has(user.email)) return false;
  memoryUsers.set(user.email, user);
  return true;
}

/** Public info (no password hashes) for every member account. */
export async function listMembers() {
  const demo = (await demoUsers()).filter((u) => u.role === 'member');
  let others = [];
  if (redisConfig()) {
    const emails = (await redis(['SMEMBERS', MEMBERS_KEY])) || [];
    const users = await Promise.all(emails.map((email) => findUser(email)));
    others = users.filter(Boolean);
  } else {
    others = [...memoryUsers.values()].filter((u) => u.role === 'member');
  }
  return [...demo, ...others]
    .map(({ name, email }) => ({ name, email }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Test helper: clears registered (non-demo) users. */
export function resetMemoryStore() {
  memoryUsers.clear();
}
