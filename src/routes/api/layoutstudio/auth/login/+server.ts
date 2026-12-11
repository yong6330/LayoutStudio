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
  if (!body || typeof body.username !== 'string' || typeof body.password !== 'string') {
    return json({ error: '닉네임과 비밀번호를 입력해 주세요.' }, { status: 400, headers: NO_STORE });
  }

  const result = loginUser(getDb(), { username: body.username, password: body.password });
  if (!result) {
    return json({ error: '닉네임 또는 비밀번호가 올바르지 않습니다.' }, { status: 401, headers: NO_STORE });
  }

  setSessionCookie(cookies, result.sessionToken, isHttpsRequest(url, request));
  return json({ user: result.user }, { status: 200, headers: NO_STORE });
};
