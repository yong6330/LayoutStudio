<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { setServerStoreAuthenticated } from '$lib/services/datastore';
  import { fetchAuthSession, registerAccount } from '$lib/layoutstudio/client/auth';
  import { sanitizeNextPath } from '$lib/layoutstudio/navigation';
  import LegalFooter from '$lib/layoutstudio/components/LegalFooter.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  let email = $state('');
  let nickname = $state('');
  let inviteCode = $state('');
  let password = $state('');
  let passwordConfirm = $state('');
  let agreedTerms = $state(false);
  let agreedPrivacy = $state(false);
  let busy = $state(false);
  let error = $state<string | null>(null);

  const safeNext = $derived(sanitizeNextPath(data.nextPath, '/space'));
  const loginHref = $derived(`${resolve('/login')}?next=${encodeURIComponent(safeNext)}`);
  const allAgreed = $derived(agreedTerms && agreedPrivacy);
  const passwordMismatch = $derived(
    passwordConfirm.length > 0 && password !== passwordConfirm
  );

  onMount(async () => {
    const session = await fetchAuthSession();
    if (session.user) {
      await goto(safeNext, { replaceState: true });
    }
  });

  function toggleAllAgreed(checked: boolean) {
    agreedTerms = checked;
    agreedPrivacy = checked;
  }

  async function handleSubmit(event: Event) {
    event.preventDefault();
    if (busy) return;

    const trimmedEmail = email.trim();
    const trimmedNickname = nickname.trim();

    if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
      error = '올바른 이메일 주소를 입력해 주세요.';
      return;
    }
    if (trimmedNickname.length < 2 || trimmedNickname.length > 32) {
      error = '닉네임은 2자 이상 32자 이하로 입력해 주세요.';
      return;
    }
    if (password.length < 6) {
      error = '비밀번호는 6자 이상 입력해 주세요.';
      return;
    }
    if (password !== passwordConfirm) {
      error = '비밀번호 확인이 일치하지 않습니다.';
      return;
    }
    if (!agreedTerms || !agreedPrivacy) {
      error = '이용약관 및 개인정보처리방침에 동의해야 가입할 수 있습니다.';
      return;
    }

    busy = true;
    error = null;
    try {
      await registerAccount({
        nickname: trimmedNickname,
        email: trimmedEmail,
        password,
        agreedTerms,
        agreedPrivacy,
        ...(inviteCode.trim() ? { inviteCode: inviteCode.trim() } : {}),
      });
      password = '';
      passwordConfirm = '';
      inviteCode = '';
      agreedTerms = false;
      agreedPrivacy = false;
      setServerStoreAuthenticated(true);
      await goto(safeNext, { invalidateAll: true });
    } catch (err) {
      error = err instanceof Error ? err.message : '회원가입에 실패했습니다.';
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head>
  <title>회원가입 · LayoutStudio</title>
</svelte:head>

<div class="min-h-screen flex flex-col bg-gray-50 text-slate-800">
  <main class="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
    <div class="mb-5 flex items-center justify-between gap-3">
      <a
        href={loginHref}
        class="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 shadow-xs transition-colors hover:bg-gray-100"
      >
        ← 로그인으로 돌아가기
      </a>
      <a
        href={resolve('/support')}
        class="text-xs font-semibold text-blue-600 hover:underline"
      >
        고객지원 · 공지사항
      </a>
    </div>

    <div class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
      <div class="mb-6">
        <p class="text-xs font-bold tracking-wider text-blue-600">LAYOUTSTUDIO ACCOUNT</p>
        <h1 class="mt-1 text-2xl font-extrabold tracking-tight text-gray-900">회원가입</h1>
        <p class="mt-1 text-xs leading-relaxed text-gray-500">
          가입을 마치면 내 SPACE로 이동해 아파트 검색과 2D/3D 도면 배치를 바로 시작할 수 있습니다.
        </p>
      </div>

      <form onsubmit={handleSubmit} class="space-y-5" novalidate>
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label class="block md:col-span-2">
            <span class="block text-xs font-semibold text-gray-700">아이디 (이메일) *</span>
            <input
              type="email"
              name="email"
              bind:value={email}
              maxlength={254}
              autocomplete="email"
              placeholder="예: hong@example.com"
              disabled={busy}
              required
              class="mt-1.5 w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm outline-blue-500"
            />
          </label>

          <label class="block">
            <span class="block text-xs font-semibold text-gray-700">닉네임 *</span>
            <input
              type="text"
              name="nickname"
              bind:value={nickname}
              minlength={2}
              maxlength={32}
              autocomplete="nickname"
              placeholder="예: 홍길동"
              disabled={busy}
              required
              class="mt-1.5 w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm outline-blue-500"
            />
          </label>

          <label class="block">
            <span class="block text-xs font-semibold text-gray-700">
              초대 코드{#if data.inviteRequired} *{/if}
            </span>
            <input
              type="text"
              name="inviteCode"
              bind:value={inviteCode}
              autocomplete="off"
              placeholder="필요한 경우에만 입력"
              disabled={busy}
              required={data.inviteRequired}
              class="mt-1.5 w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm outline-blue-500"
            />
          </label>

          <label class="block">
            <span class="block text-xs font-semibold text-gray-700">비밀번호 *</span>
            <input
              type="password"
              name="password"
              bind:value={password}
              minlength={6}
              maxlength={256}
              autocomplete="new-password"
              placeholder="6자 이상 입력"
              disabled={busy}
              required
              class="mt-1.5 w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm outline-blue-500"
            />
          </label>

          <label class="block">
            <span class="block text-xs font-semibold text-gray-700">비밀번호 확인 *</span>
            <input
              type="password"
              name="passwordConfirm"
              bind:value={passwordConfirm}
              minlength={6}
              maxlength={256}
              autocomplete="new-password"
              placeholder="비밀번호를 한 번 더"
              disabled={busy}
              required
              class="mt-1.5 w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm outline-blue-500"
            />
          </label>
        </div>

        {#if passwordMismatch}
          <p role="status" class="text-xs font-semibold text-red-600">
            비밀번호가 일치하지 않습니다.
          </p>
        {/if}

        <fieldset class="space-y-2.5 rounded-xl border border-gray-200 bg-gray-50 p-4">
          <legend class="sr-only">필수 약관 동의</legend>
          <label class="flex cursor-pointer items-center gap-2.5 text-xs font-bold text-gray-900">
            <input
              type="checkbox"
              checked={allAgreed}
              disabled={busy}
              onchange={(event) => toggleAllAgreed(event.currentTarget.checked)}
              class="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            />
            <span>전체 동의</span>
          </label>

          <div class="space-y-2 border-t border-gray-200 pt-2.5 text-xs text-gray-700">
            <div class="flex items-center justify-between gap-2">
              <label class="flex flex-1 cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  bind:checked={agreedTerms}
                  disabled={busy}
                  aria-required="true"
                  class="h-4 w-4 shrink-0 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                <span>[필수] 이용약관 동의 (만 14세 이상)</span>
              </label>
              <a
                href={resolve('/terms')}
                target="_blank"
                rel="noopener noreferrer"
                class="shrink-0 font-semibold text-blue-600 underline hover:text-blue-700"
              >
                [보기]
              </a>
            </div>

            <div class="flex items-center justify-between gap-2">
              <label class="flex flex-1 cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  bind:checked={agreedPrivacy}
                  disabled={busy}
                  aria-required="true"
                  class="h-4 w-4 shrink-0 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                <span>[필수] 개인정보처리방침 동의</span>
              </label>
              <a
                href={resolve('/privacy')}
                target="_blank"
                rel="noopener noreferrer"
                class="shrink-0 font-semibold text-blue-600 underline hover:text-blue-700"
              >
                [보기]
              </a>
            </div>
          </div>
        </fieldset>

        {#if error}
          <p role="alert" class="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
            {error}
          </p>
        {/if}

        <button
          type="submit"
          disabled={busy}
          class="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? '가입 처리 중…' : '회원가입'}
        </button>
      </form>
    </div>
  </main>

  <LegalFooter />
</div>
