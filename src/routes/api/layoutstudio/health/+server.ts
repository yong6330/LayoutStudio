import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '$lib/layoutstudio/server/db';

const NO_STORE = { 'Cache-Control': 'no-store' };

export const GET: RequestHandler = async () => {
  const timestamp = new Date().toISOString();
  try {
    getDb().prepare('SELECT 1 AS ok').get();
    return json({ ok: true, db: 'ok', timestamp }, { status: 200, headers: NO_STORE });
  } catch {
    return json({ ok: false, db: 'error', timestamp }, { status: 503, headers: NO_STORE });
  }
};
