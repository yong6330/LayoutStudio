import {
  getServerStoreAuthEpoch,
  getServerStoreAuthenticated,
  setServerStoreAuthenticated,
} from '$lib/services/datastore';

export interface ClientAuthUser {
  id: string;
  username: string;
  nickname: string;
  email: string | null;
  createdAt: string;
}

export interface AuthSessionState {
  user: ClientAuthUser | null;
  inviteRequired: boolean;
}

export interface RegisterAccountInput {
  nickname: string;
  email: string;
  password: string;
  agreedTerms: boolean;
  agreedPrivacy: boolean;
  inviteCode?: string;
}

let lastSyncedUserId: string | null | undefined = undefined;
let lastSyncedAuthEpoch = -1;

function syncStoreAuthState(user: ClientAuthUser | null): void {
  const nextUserId = user?.id ?? null;
  const nextAuthed = Boolean(user);
  const storeAuthed = getServerStoreAuthenticated();
  const epoch = getServerStoreAuthEpoch();

  // Preserve the cached ServerDataStore (and its optimistic-lock version map) when the same user is already active.
  if (
    storeAuthed === nextAuthed &&
    epoch === lastSyncedAuthEpoch &&
    nextUserId === lastSyncedUserId
  ) {
    return;
  }

  if (lastSyncedUserId && nextUserId && lastSyncedUserId !== nextUserId) {
    setServerStoreAuthenticated(false);
  }
  setServerStoreAuthenticated(nextAuthed);
  lastSyncedUserId = nextUserId;
  lastSyncedAuthEpoch = getServerStoreAuthEpoch();
}

async function readApiError(res: Response, fallback: string): Promise<string> {
  try {
    const payload = (await res.json()) as { error?: unknown };
    if (typeof payload?.error === 'string' && payload.error.trim()) {
      return payload.error;
    }
  } catch {
    /* ignore non-JSON error body */
  }
  return fallback;
}

/** Query current session status and sync datastore routing state. */
export async function fetchAuthSession(): Promise<AuthSessionState> {
  try {
    const res = await fetch('/api/layoutstudio/auth/me', { credentials: 'same-origin' });
    if (!res.ok) {
      syncStoreAuthState(null);
      return { user: null, inviteRequired: false };
    }
    const body = (await res.json()) as {
      user?: ClientAuthUser | null;
      inviteRequired?: boolean;
    };
    const user = body?.user ?? null;
    syncStoreAuthState(user);
    return {
      user,
      inviteRequired: Boolean(body?.inviteRequired),
    };
  } catch {
    syncStoreAuthState(null);
    return { user: null, inviteRequired: false };
  }
}

/** Authenticate an existing account by email (or legacy username) and switch localStore to server mode. */
export async function loginWithPassword(
  email: string,
  password: string
): Promise<ClientAuthUser> {
  const res = await fetch('/api/layoutstudio/auth/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    throw new Error(await readApiError(res, '로그인에 실패했습니다.'));
  }
  const body = (await res.json()) as { user: ClientAuthUser };
  syncStoreAuthState(body.user);
  return body.user;
}

/** Register a new account and immediately switch localStore to server mode. */
export async function registerAccount(input: RegisterAccountInput): Promise<ClientAuthUser> {
  const res = await fetch('/api/layoutstudio/auth/register', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      nickname: input.nickname,
      email: input.email,
      password: input.password,
      agreedTerms: input.agreedTerms,
      agreedPrivacy: input.agreedPrivacy,
      ...(input.inviteCode?.trim() ? { inviteCode: input.inviteCode.trim() } : {}),
    }),
  });
  if (!res.ok) {
    throw new Error(await readApiError(res, '회원가입에 실패했습니다.'));
  }
  const body = (await res.json()) as { user: ClientAuthUser };
  syncStoreAuthState(body.user);
  return body.user;
}

/** Revoke current session and fall back to browser-local storage. */
export async function logoutAccount(): Promise<void> {
  try {
    await fetch('/api/layoutstudio/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
    });
  } finally {
    setServerStoreAuthenticated(false);
    lastSyncedUserId = null;
    lastSyncedAuthEpoch = getServerStoreAuthEpoch();
  }
}
