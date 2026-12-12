<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { asset, resolve } from '$app/paths';
  import { setServerStoreAuthenticated } from '$lib/services/datastore';
  import { fetchAuthSession, loginWithPassword } from '$lib/layoutstudio/client/auth';
  import { sanitizeNextPath } from '$lib/layoutstudio/navigation';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  let email = $state('');
  let password = $state('');
  let busy = $state(false);
  let error = $state<string | null>(null);

  const safeNext = $derived(sanitizeNextPath(data.nextPath, '/space'));
  const signupHref = $derived(`${resolve('/signup')}?next=${encodeURIComponent(safeNext)}`);

  onMount(async () => {
    const session = await fetchAuthSession();
    if (session.user) {
      await goto(safeNext, { replaceState: true });
    }
  });

  async function handleSubmit(event: Event) {
    event.preventDefault();
    if (busy) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      error = '아이디(이메일)를 입력해 주세요.';
      return;
    }
    if (!password) {
      error = '비밀번호를 입력해 주세요.';
      return;
    }

    busy = true;
    error = null;
    try {
      await loginWithPassword(trimmedEmail, password);
      password = '';
      setServerStoreAuthenticated(true);
      await goto(safeNext, { invalidateAll: true });
    } catch (err) {
      error = err instanceof Error ? err.message : '로그인에 실패했습니다.';
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head>
  <title>로그인 · LayoutStudio</title>
</svelte:head>

<div class="ls-login-page">
  <section class="ls-login-hero" aria-label="LayoutStudio 소개">
    <a class="ls-login-brand" href={resolve('/')} aria-label="LayoutStudio 랜딩 페이지">
      Layout<span>Studio</span>
    </a>

    <div class="ls-login-hero-copy">
      <p class="ls-login-eyebrow">우리 집 도면에서 바로 배치</p>
      <h1 class="ls-login-headline">아파트 검색부터<br />가구 배치까지.</h1>
      <p class="ls-login-lead">
        전국 46,000+ 아파트 단지 검색으로 평면도를 바로 찾고, AI 2D/3D 도면 자동 변환으로 벽과 방을
        생성해 가구를 배치하세요. 모든 작업은 PC와 모바일을 잇는 계정의 SPACE에 안전하게 동기화됩니다.
      </p>
    </div>

    <div class="ls-login-mark-wrap">
      <img
        class="ls-login-mark"
        src={asset('assets/onestudio-logo-light.svg')}
        alt="ONESTUDIO"
      />
    </div>
  </section>

  <section class="ls-login-panel" aria-labelledby="ls-login-heading">
    <form class="ls-login-card" onsubmit={handleSubmit} novalidate>
      <p class="ls-login-step">01</p>
      <h2 id="ls-login-heading">로그인</h2>
      {#if data.hasExplicitNext}
        <p class="ls-login-context">LayoutStudio는 로그인 후 이용할 수 있습니다. 로그인하면 SPACE로 바로 이동합니다.</p>
      {/if}

      <label class="ls-login-field">
        <span>아이디 (이메일)</span>
        <input
          type="email"
          name="email"
          bind:value={email}
          maxlength={254}
          autocomplete="username"
          placeholder="name@example.com"
          disabled={busy}
          required
        />
      </label>

      <label class="ls-login-field">
        <span>비밀번호</span>
        <input
          type="password"
          name="password"
          bind:value={password}
          maxlength={256}
          autocomplete="current-password"
          placeholder="비밀번호 입력"
          disabled={busy}
          required
        />
      </label>

      {#if error}
        <p class="ls-login-status" role="alert">{error}</p>
      {/if}

      <button type="submit" class="ls-login-submit" disabled={busy}>
        {busy ? '로그인 중…' : '로그인'}
      </button>

      <p class="ls-login-signup-row">
        <a href={signupHref}>처음이신가요? 회원가입</a>
      </p>

      <div class="ls-login-sub-links">
        <a href={resolve('/support')}>고객지원 · 공지사항</a>
        <span aria-hidden="true">·</span>
        <a href={resolve('/')}>랜딩으로 돌아가기</a>
      </div>
    </form>
  </section>
</div>

<style>
  .ls-login-page {
    min-height: 100dvh;
    width: 100%;
    display: grid;
    grid-template-columns: minmax(0, 1.45fr) minmax(22rem, 1fr);
    background: #0b1730;
    color: #fff;
    overflow-x: hidden;
  }

  .ls-login-hero {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 2.5rem;
    padding: clamp(2rem, 6vh, 4.25rem) clamp(1.5rem, 6vw, 6.5rem);
    background:
      radial-gradient(circle at 18% 22%, rgba(59, 130, 246, 0.24), transparent 55%),
      radial-gradient(circle at 80% 80%, rgba(15, 159, 154, 0.14), transparent 50%),
      #0b1730;
    min-width: 0;
  }

  .ls-login-brand {
    width: max-content;
    font-size: 1.25rem;
    font-weight: 900;
    letter-spacing: -0.02em;
    color: #fff;
    text-decoration: none;
  }

  .ls-login-brand span {
    color: #60a5fa;
  }

  .ls-login-hero-copy {
    max-width: 38rem;
  }

  .ls-login-eyebrow {
    font-size: 0.875rem;
    font-weight: 800;
    color: #93c5fd;
    margin: 0 0 1rem;
  }

  .ls-login-headline {
    font-size: clamp(2.35rem, 5.6vw, 4.75rem);
    line-height: 1.06;
    font-weight: 900;
    letter-spacing: -0.04em;
    margin: 0;
    color: #fff;
    word-break: keep-all;
  }

  .ls-login-lead {
    margin: 1.5rem 0 0;
    font-size: 1rem;
    line-height: 1.75;
    color: rgba(226, 232, 240, 0.82);
    word-break: keep-all;
  }

  .ls-login-mark-wrap {
    display: flex;
    align-items: center;
  }

  .ls-login-mark {
    width: auto;
    height: 1.75rem;
    opacity: 0.9;
    display: block;
  }

  .ls-login-panel {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: clamp(2rem, 5vh, 3.5rem) clamp(1.25rem, 4vw, 3.5rem);
    background: #0e1d3b;
    border-left: 1px solid rgba(255, 255, 255, 0.08);
    min-width: 0;
  }

  .ls-login-card {
    width: 100%;
    max-width: 26.5rem;
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 2rem;
    border-radius: 1.25rem;
    background: rgba(15, 31, 64, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: 0 24px 64px rgba(3, 10, 26, 0.45);
  }

  .ls-login-step {
    width: max-content;
    margin: 0;
    font-family: ui-monospace, Menlo, monospace;
    font-size: 0.75rem;
    font-weight: 700;
    color: #cbd5e1;
    padding-bottom: 0.35rem;
    border-bottom: 3px solid #60a5fa;
  }

  .ls-login-card h2 {
    margin: 0 0 0.25rem;
    font-size: 1.85rem;
    font-weight: 900;
    letter-spacing: -0.03em;
    color: #fff;
  }

  .ls-login-context {
    margin: 0;
    padding: 0.65rem 0.85rem;
    border-radius: 0.65rem;
    background: rgba(59, 130, 246, 0.14);
    border: 1px solid rgba(96, 165, 250, 0.32);
    color: #bfdbfe;
    font-size: 0.78rem;
    line-height: 1.5;
  }

  .ls-login-field {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    font-size: 0.78rem;
    font-weight: 800;
    color: #cbd5e1;
  }

  .ls-login-card .ls-login-field input {
    height: 3rem;
    width: 100%;
    padding: 0 1rem;
    border-radius: 0.6rem;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: #08142b;
    color: #fff;
    font-size: 0.95rem;
    font-weight: 500;
  }

  .ls-login-card .ls-login-field input::placeholder {
    color: #64748b;
  }

  .ls-login-card .ls-login-field input:focus {
    outline: none;
    border-color: #60a5fa;
    box-shadow: 0 0 0 3px rgba(96, 165, 250, 0.25);
  }

  .ls-login-status {
    margin: 0;
    padding: 0.65rem 0.85rem;
    border-radius: 0.6rem;
    background: rgba(239, 68, 68, 0.14);
    border: 1px solid rgba(248, 113, 113, 0.35);
    font-size: 0.82rem;
    font-weight: 700;
    color: #fecaca;
  }

  .ls-login-submit {
    height: 3.1rem;
    margin-top: 0.25rem;
    border: 0;
    border-radius: 0.6rem;
    background: #60a5fa;
    color: #06132b;
    font-size: 1rem;
    font-weight: 900;
    cursor: pointer;
    transition: filter 0.15s ease;
  }

  .ls-login-submit:hover:not(:disabled) {
    filter: brightness(1.08);
  }

  .ls-login-submit:disabled {
    opacity: 0.55;
    cursor: default;
  }

  .ls-login-signup-row {
    margin: 0.25rem 0 0;
    text-align: center;
    font-size: 0.85rem;
  }

  .ls-login-signup-row a {
    color: #e2e8f0;
    font-weight: 700;
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .ls-login-signup-row a:hover {
    color: #fff;
  }

  .ls-login-sub-links {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.55rem;
    padding-top: 0.75rem;
    border-top: 1px solid rgba(255, 255, 255, 0.1);
    font-size: 0.8rem;
    color: #94a3b8;
  }

  .ls-login-sub-links a {
    color: #cbd5e1;
    text-decoration: none;
  }

  .ls-login-sub-links a:hover {
    color: #fff;
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  @media (max-width: 767px) {
    .ls-login-page {
      grid-template-columns: minmax(0, 1fr);
    }

    .ls-login-hero {
      padding: 2rem 1.25rem 1.75rem;
      gap: 1.5rem;
    }

    .ls-login-panel {
      padding: 1.5rem 1.25rem 2.5rem;
      border-left: 0;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
    }

    .ls-login-card {
      padding: 1.5rem;
    }
  }
</style>
