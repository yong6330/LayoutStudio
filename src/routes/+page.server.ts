import { redirect } from '@sveltejs/kit';
import { sanitizeNextPath } from '$lib/layoutstudio/navigation';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
  const authParam = url.searchParams.get('auth');
  if (authParam === 'login' || authParam === 'register') {
    const rawNext = url.searchParams.get('next');
    const safeNext = rawNext ? sanitizeNextPath(rawNext, '/space') : null;
    if (locals.user) {
      throw redirect(303, safeNext ?? '/space');
    }
    const target = authParam === 'register' ? '/signup' : '/login';
    throw redirect(303, safeNext ? `${target}?next=${encodeURIComponent(safeNext)}` : target);
  }

  return {
    user: locals.user,
    inviteRequired: Boolean(process.env.INVITE_CODE?.trim()),
  };
};
