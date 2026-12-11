import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
  if (!locals.user) {
    const next = `${url.pathname}${url.search}`;
    throw redirect(303, `/?auth=login&next=${encodeURIComponent(next)}`);
  }
  return { user: locals.user };
};
