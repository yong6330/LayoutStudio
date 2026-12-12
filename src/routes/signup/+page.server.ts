import { redirect } from '@sveltejs/kit';
import { sanitizeNextPath } from '$lib/layoutstudio/navigation';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
  const nextPath = sanitizeNextPath(url.searchParams.get('next'), '/space');
  if (locals.user) {
    throw redirect(303, nextPath);
  }
  return {
    nextPath,
    inviteRequired: Boolean(process.env.INVITE_CODE?.trim()),
  };
};
