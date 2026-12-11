import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
  const isEmbed = url.searchParams.get('embed') === '1';
  if (!locals.user && !isEmbed) {
    const next = `${url.pathname}${url.search}`;
    throw redirect(303, `/?auth=login&next=${encodeURIComponent(next)}`);
  }
  return { user: locals.user };
};
