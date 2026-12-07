import { handleApiRequest } from './_lib/router.js';

/**
 * Vercel serverless function. vercel.json rewrites every /api/* request here
 * (as /api?route=...), so all auth endpoints share one function instance.
 */
export default function handler(req, res) {
  return handleApiRequest(req, res);
}
