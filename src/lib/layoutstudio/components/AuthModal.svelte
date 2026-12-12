<script lang="ts">
  import { onMount } from 'svelte';
  import { resolve } from '$app/paths';
  import { modalDialog, reconcileNativeClose } from '$lib/utils/modalDialog';
  import {
    fetchAuthSession,
    loginWithPassword,
    registerAccount,
    type ClientAuthUser,
  } from '$lib/layoutstudio/client/auth';

  interface Props {
    open?: boolean;
    initialMode?: 'login' | 'register';
    inviteRequired?: boolean | null;
    message?: string | null;
    onClose: () => void;
    onSuccess: (user: ClientAuthUser) => void | Promise<void>;
  }

  let {
    open = true,
    initialMode = 'login',
    inviteRequired = null,
    message = null,
    onClose,
    onSuccess,
  }: Props = $props();

  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  let mode = $state<'login' | 'register'>('login');
  let nickname = $state('');
  let email = $state('');
  let password = $state('');
  let inviteCode = $state('');
  let agreedTerms = $state(false);
  let agreedPrivacy = $state(false);
  let showInviteField = $state(false);
  let busy = $state(false);
  let error = $state<string | null>(null);

  const allAgreed = $derived(agreedTerms && agreedPrivacy);

  $effect(() => {
    if (open) {
      mode = initialMode;
      error = null;
      agreedTerms = false;
      agreedPrivacy = false;
      if (inviteRequired !== null) {
        showInviteField = inviteRequired;
      }
    }
  });

  onMount(() => {
    if (inviteRequired === null) {
      void fetchAuthSession().then((session) => {
        showInviteField = session.inviteRequired;
      });
    }
  });

  function switchMode(next: 'login' | 'register') {
    if (busy) return;
    mode = next;
    error = null;
  }

  function toggleAllAgreed(checked: boolean) {
    agreedTerms = checked;
    agreedPrivacy = checked;
  }

  async function handleSubmit(event: Event) {
    event.preventDefault();
    if (busy) return;

    const trimmedEmail = email.trim();
    if (mode === 'register') {
      const trimmedNickname = nickname.trim();
      if (trimmedNickname.length < 2 || trimmedNickname.length > 32) {
        error = '닉네임은 2자 이상 32자 이하로 입력해 주세요.';
        return;
      }
      if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
        error = '올바른 이메일 주소를 입력해 주세요.';
        return;
      }
      if (password.length < 6) {
        error = '비밀번호는 6자 이상 입력해 주세요.';
        return;
      }
      if (!agreedTerms || !agreedPrivacy) {
        error = '이용약관 및 개인정보처리방침에 동의해야 가입할 수 있습니다.';
        return;
      }
    } else {
      if (!trimmedEmail) {
        error = '아이디(이메일)를 입력해 주세요.';
        return;
      }
      if (password.length < 6) {
        error = '비밀번호는 6자 이상 입력해 주세요.';
        return;
      }
    }

    busy = true;
    error = null;
    try {
      const user =
        mode === 'login'
          ? await loginWithPassword(trimmedEmail, password)
          : await registerAccount({
              nickname: nickname.trim(),
              email: trimmedEmail,
              password,
              agreedTerms,
              agreedPrivacy,
              inviteCode: showInviteField ? inviteCode : undefined,
            });
      password = '';
      inviteCode = '';
      agreedTerms = false;
      agreedPrivacy = false;
      await onSuccess(user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '인증 처리에 실패했습니다.';
      if (msg.includes('초대 코드')) {
        showInviteField = true;
      }
      error = msg;
    } finally {
      busy = false;
    }
  }
</script>

{#if open}
  <dialog
    use:modalDialog
    aria-labelledby="ls-auth-title"
    oncancel={(event) => {
      if (busy) event.preventDefault();
      else onClose();
    }}
    onclose={(event) => reconcileNativeClose(event, busy, onClose)}
    class="m-auto w-[27rem] max-w-[calc(100vw-2rem)] max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-0 text-slate-800 shadow-2xl backdrop:bg-black/50"
  >
    <div class="flex items-center justify-between border-b border-gray-100 px-6 py-4">
      <div>
        <h2 id="ls-auth-title" class="text-lg font-bold text-gray-900">
          LayoutStudio {mode === 'login' ? '로그인' : '회원가입'}
        </h2>
        <p class="mt-0.5 text-xs text-gray-500">
          로그인하면 내 SPACE의 도면이 계정에 동기화되고 공유 링크를 만들 수 있습니다.
        </p>
      </div>
      <button
        type="button"
        aria-label="닫기"
        onclick={onClose}
        disabled={busy}
        class="rounded px-2 py-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 disabled:opacity-40"
      >
        ✕
      </button>
    </div>

    <div class="px-6 pt-4">
      <div class="grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1 text-sm font-semibold">
        <button
          type="button"
          onclick={() => switchMode('login')}
          disabled={busy}
          aria-pressed={mode === 'login'}
          class="rounded-lg py-2 transition-colors {mode === 'login'
            ? 'bg-white text-gray-900 shadow-sm'
            : 'text-gray-500 hover:text-gray-800'}"
        >
          로그인
        </button>
        <button
          type="button"
          onclick={() => switchMode('register')}
          disabled={busy}
          aria-pressed={mode === 'register'}
          class="rounded-lg py-2 transition-colors {mode === 'register'
            ? 'bg-white text-gray-900 shadow-sm'
            : 'text-gray-500 hover:text-gray-800'}"
        >
          회원가입
        </button>
      </div>
    </div>

    <form onsubmit={handleSubmit} class="space-y-4 px-6 py-5">
      {#if message}
        <p class="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-700">
          {message}
        </p>
      {/if}

      {#if mode === 'register'}
        <div>
          <label for="ls-auth-nickname" class="block text-xs font-semibold text-gray-700">
            닉네임
          </label>
          <input
            id="ls-auth-nickname"
            type="text"
            bind:value={nickname}
            minlength={2}
            maxlength={32}
            autocomplete="nickname"
            placeholder="예: 홍길동"
            disabled={busy}
            required
            class="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-blue-500"
          />
        </div>

        <div>
          <label for="ls-auth-email" class="block text-xs font-semibold text-gray-700">
            아이디 (이메일)
          </label>
          <input
            id="ls-auth-email"
            type="email"
            bind:value={email}
            maxlength={254}
            autocomplete="email"
            placeholder="예: name@example.com"
            disabled={busy}
            required
            class="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-blue-500"
          />
        </div>
      {:else}
        <div>
          <label for="ls-auth-login-email" class="block text-xs font-semibold text-gray-700">
            아이디 (이메일)
          </label>
          <input
            id="ls-auth-login-email"
            type="text"
            inputmode="email"
            bind:value={email}
            maxlength={254}
            autocomplete="username"
            placeholder="이메일 주소 입력"
            disabled={busy}
            required
            class="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-blue-500"
          />
        </div>
      {/if}

      <div>
        <label for="ls-auth-password" class="block text-xs font-semibold text-gray-700">
          비밀번호
        </label>
        <input
          id="ls-auth-password"
          type="password"
          bind:value={password}
          minlength={6}
          maxlength={256}
          autocomplete={mode === 'login' ? 'current-password' : 'new-password'}
          placeholder="6자 이상 입력"
          disabled={busy}
          required
          class="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-blue-500"
        />
      </div>

      {#if mode === 'register' && showInviteField}
        <div>
          <label for="ls-auth-invite" class="block text-xs font-semibold text-gray-700">
            초대 코드
          </label>
          <input
            id="ls-auth-invite"
            type="text"
            bind:value={inviteCode}
            autocomplete="off"
            placeholder="운영자로부터 받은 초대 코드"
            disabled={busy}
            required
            class="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-blue-500"
          />
        </div>
      {/if}

      {#if mode === 'register'}
        <fieldset class="space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-3">
          <legend class="sr-only">필수 약관 동의</legend>
          <label class="flex cursor-pointer items-center gap-2 text-xs font-bold text-gray-800">
            <input
              type="checkbox"
              checked={allAgreed}
              disabled={busy}
              onchange={(event) => toggleAllAgreed(event.currentTarget.checked)}
              class="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            />
            <span>전체 동의</span>
          </label>

          <div class="space-y-1.5 border-t border-gray-200 pt-2 text-xs text-gray-700">
            <div class="flex items-center justify-between gap-2">
              <label class="flex flex-1 cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  bind:checked={agreedTerms}
                  disabled={busy}
                  aria-required="true"
                  class="h-4 w-4 shrink-0 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                <span>[필수] 이용약관에 동의합니다 (만 14세 이상)</span>
              </label>
              <a
                href={resolve('/terms')}
                target="_blank"
                rel="noopener noreferrer"
                class="shrink-0 font-semibold text-blue-600 underline hover:text-blue-700"
              >
                보기
              </a>
            </div>

            <div class="flex items-center justify-between gap-2">
              <label class="flex flex-1 cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  bind:checked={agreedPrivacy}
                  disabled={busy}
                  aria-required="true"
                  class="h-4 w-4 shrink-0 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                <span>[필수] 개인정보처리방침에 동의합니다</span>
              </label>
              <a
                href={resolve('/privacy')}
                target="_blank"
                rel="noopener noreferrer"
                class="shrink-0 font-semibold text-blue-600 underline hover:text-blue-700"
              >
                보기
              </a>
            </div>
          </div>
        </fieldset>
      {/if}

      {#if error}
        <p role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          {error}
        </p>
      {/if}

      <div class="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onclick={onClose}
          disabled={busy}
          class="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40"
        >
          취소
        </button>
        <button
          type="submit"
          disabled={busy}
          class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
        >
          {#if busy}
            처리 중…
          {:else if mode === 'login'}
            로그인
          {:else}
            가입하기
          {/if}
        </button>
      </div>
    </form>
  </dialog>
{/if}
