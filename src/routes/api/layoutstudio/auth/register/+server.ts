import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '$lib/layoutstudio/server/db';
import {
  AuthError,
  isHttpsRequest,
  readJsonObject,
  registerUser,
  setSessionCookie,
} from '$lib/layoutstudio/server/auth';

const NO_STORE = { 'Cache-Control': 'no-store' };

export const POST: RequestHandler = async ({ request, url, cookies }) => {
  const body = await readJsonObject(request);
  if (
    !body ||
    typeof body.nickname !== 'string' ||
    typeof body.email !== 'string' ||
    typeof body.password !== 'string'
  ) {
    return json(
      { error: '닉네임, 이메일, 비밀번호를 입력해 주세요.' },
      { status: 400, headers: NO_STORE }
    );
  }

  try {
    const { user, sessionToken } = registerUser(getDb(), {
      nickname: body.nickname,
      email: body.email,
      password: body.password,
      agreedTerms: body.agreedTerms === true,
      agreedPrivacy: body.agreedPrivacy === true,
      inviteCode: typeof body.inviteCode === 'string' ? body.inviteCode : undefined,
      expectedInviteCode: process.env.INVITE_CODE,
    });
    setSessionCookie(cookies, sessionToken, isHttpsRequest(url, request));
    return json({ user }, { status: 201, headers: NO_STORE });
  } catch (err) {
    if (err instanceof AuthError) {
      return json({ error: err.message }, { status: err.status, headers: NO_STORE });
    }
    throw err;
  }
};
