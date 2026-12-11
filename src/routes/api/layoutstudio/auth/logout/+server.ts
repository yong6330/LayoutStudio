import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '$lib/layoutstudio/server/db';
import {
  SESSION_COOKIE,
  clearSessionCookie,
  isHttpsRequest,
  revokeSession,
} from '$lib/layoutstudio/server/auth';

const NO_STORE = { 'Cache-Control': 'no-store' };

export const POST: RequestHandler = async ({ request, url, cookies }) => {
  const token = cookies.get(SESSION_COOKIE);
  try {
    if (token) {
      revokeSession(getDb(), token);
    }
  } finally {
    clearSessionCookie(cookies, isHttpsRequest(url, request));
  }
  return json({ ok: true }, { status: 200, headers: NO_STORE });
};
