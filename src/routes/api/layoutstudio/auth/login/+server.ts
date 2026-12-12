import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '$lib/layoutstudio/server/db';
import {
  isHttpsRequest,
  loginUser,
  readJsonObject,
  setSessionCookie,
} from '$lib/layoutstudio/server/auth';

const NO_STORE = { 'Cache-Control': 'no-store' };

export const POST: RequestHandler = async ({ request, url, cookies }) => {
  const body = await readJsonObject(request);
  const identifier =
    body && typeof body.email === 'string'
      ? body.email
      : body && typeof body.username === 'string'
        ? body.username
        : null;
  if (!body || identifier === null || typeof body.password !== 'string') {
    return json({ error: '이메일과 비밀번호를 입력해 주세요.' }, { status: 400, headers: NO_STORE });
  }

  const result = loginUser(getDb(), { email: identifier, password: body.password });
  if (!result) {
    return json({ error: '이메일 또는 비밀번호가 올바르지 않습니다.' }, { status: 401, headers: NO_STORE });
  }

  setSessionCookie(cookies, result.sessionToken, isHttpsRequest(url, request));
  return json({ user: result.user }, { status: 200, headers: NO_STORE });
};
