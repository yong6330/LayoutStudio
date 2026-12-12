import type { PageServerLoad } from './$types';
import { listPublicNotices } from '$lib/layoutstudio/server/notices';

export const load: PageServerLoad = async ({ locals, url }) => {
  const notices = listPublicNotices();
  const requestedId = url.searchParams.get('id')?.trim() ?? '';
  const initialNoticeId =
    notices.find((item) => item.id === requestedId)?.id ?? notices[0]?.id ?? '';

  return {
    user: locals.user,
    notices,
    initialNoticeId,
  };
};
