import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

const NO_STORE = { 'Cache-Control': 'no-store' };

export const GET: RequestHandler = async ({ locals }) => {
  return json(
    {
      user: locals.user ?? null,
      inviteRequired: Boolean(process.env.INVITE_CODE?.trim()),
    },
    { status: 200, headers: NO_STORE }
  );
};
