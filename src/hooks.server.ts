import type { Handle } from '@sveltejs/kit/hooks';
import * as env from '$app/env/public';
import { frameAncestorsPolicy, parseAllowedOrigins } from '$lib/embed/origins';
import { getDb } from '$lib/layoutstudio/server/db';
import { SESSION_COOKIE, getUserBySessionToken } from '$lib/layoutstudio/server/auth';

// Embed mode (docs/embedding-v1.md): who may put the editor in a frame. Read once; the variable is fixed for
// the life of the server. With it unset no header is added and every response is exactly as before.
const allowed = parseAllowedOrigins(env.PUBLIC_EMBED_ALLOWED_ORIGINS);
for (const { entry, reason } of allowed.rejected) {
  console.warn(`PUBLIC_EMBED_ALLOWED_ORIGINS: ignored ${JSON.stringify(entry)}: ${reason}.`);
}
if (allowed.configured && !allowed.origins.length && !allowed.self) {
  console.warn('PUBLIC_EMBED_ALLOWED_ORIGINS has no usable origin: embed mode stays off and no page may frame the editor.');
}
const policy = frameAncestorsPolicy(allowed);

export const handle: Handle = async ({ event, resolve }) => {
  const token = event.cookies.get(SESSION_COOKIE);
  if (token) {
    try {
      event.locals.user = getUserBySessionToken(getDb(), token);
    } catch (err) {
      console.error('LayoutStudio session lookup failed:', err instanceof Error ? err.message : err);
      event.locals.user = null;
    }
  } else {
    event.locals.user = null;
  }

  const response = await resolve(event);
  if (policy) {
    // A response whose headers cannot be changed (none of ours today) keeps them: never fail a request over this.
    try { response.headers.append('Content-Security-Policy', policy); } catch { /* immutable headers */ }
  }
  return response;
};
