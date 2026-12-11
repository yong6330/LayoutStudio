<script lang="ts">
  import { onMount } from 'svelte';
  import { goto, invalidateAll } from '$app/navigation';
  import { asset, resolve } from '$app/paths';
  import { page } from '$app/state';
  import { t } from '$lib/i18n';
  import { isEmbedded } from '$lib/embed/session';
  import { fetchAuthSession, logoutAccount, type ClientAuthUser } from '$lib/layoutstudio/client/auth';
  import { sanitizeNextPath } from '$lib/layoutstudio/navigation';
  import AuthModal from '$lib/layoutstudio/components/AuthModal.svelte';
  import LandingPage from '$lib/layoutstudio/components/LandingPage.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  let embeddedFrame = $state(false);
  let localUser = $state<ClientAuthUser | null | undefined>(undefined);
  const user = $derived(localUser !== undefined ? localUser : data.user);

  let authModalOpen = $state(false);
  let authInitialMode = $state<'login' | 'register'>('login');
  let authMessage = $state<string | null>(null);
  let nextPath = $state('/space');
  let handledSearch = '';

  $effect(() => {
    if (embeddedFrame) return;
    const search = page.url.search;
    if (search === handledSearch) return;
    handledSearch = search;

    const params = new URLSearchParams(search);
    nextPath = sanitizeNextPath(params.get('next'), '/space');
    const authParam = params.get('auth');
    if (!user && (authParam === 'login' || authParam === 'register')) {
      authInitialMode = authParam;
      authMessage = 'LayoutStudio SPACE는 로그인 후 이용할 수 있습니다.';
      authModalOpen = true;
    }
  });

  onMount(async () => {
    if (isEmbedded()) {
      embeddedFrame = true;
      void goto(resolve('/editor?embed=1'), { replaceState: true });
      return;
    }

    const session = await fetchAuthSession();
    localUser = session.user;
  });

  function openAuthModal(mode: 'login' | 'register' = 'login') {
    authInitialMode = mode;
    authMessage = null;
    authModalOpen = true;
  }

  function closeAuthModal() {
    authModalOpen = false;
  }

  async function handleAuthSuccess(loggedInUser: ClientAuthUser) {
    localUser = loggedInUser;
    authModalOpen = false;
    authMessage = null;
    const target = sanitizeNextPath(nextPath, '/space');
    await goto(target, { invalidateAll: true });
  }

  async function handleLogout() {
    await logoutAccount();
    localUser = null;
    await invalidateAll();
  }
</script>

<svelte:head>
  <title>LayoutStudio SPACE</title>
  <meta
    name="description"
    content="도면을 실측 공간으로, 가구 배치는 현실적으로. 2D 실측 편집과 3D 미리보기, 한국 아파트 평형, 기기 간 클라우드 동기화와 모바일 편집을 지원하는 LayoutStudio SPACE입니다."
  />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="LayoutStudio SPACE" />
  <meta
    property="og:description"
    content="도면을 실측 공간으로, 가구 배치는 현실적으로. 2D 실측 편집과 3D 미리보기를 브라우저에서."
  />
  <meta property="og:url" content="https://layoutstudio.onestudio.kr/" />
  <meta property="og:image" content="https://layoutstudio.onestudio.kr/assets/preview-image.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:site_name" content="LayoutStudio SPACE" />

  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="LayoutStudio SPACE" />
  <meta
    name="twitter:description"
    content="도면을 실측 공간으로, 가구 배치는 현실적으로. 2D 실측 편집과 3D 미리보기를 브라우저에서."
  />
  <meta name="twitter:image" content="https://layoutstudio.onestudio.kr/assets/preview-image.png" />
  <link rel="stylesheet" href={asset('styles/landing.css')} />
</svelte:head>

{#if embeddedFrame}
  <div role="status" class="fixed inset-0 z-[200] flex items-center justify-center bg-white text-gray-400 dark:bg-slate-900">
    {$t('embed.waiting')}
  </div>
{:else}
  <LandingPage {user} onOpenAuth={openAuthModal} onLogout={handleLogout} />
  <AuthModal
    open={authModalOpen}
    initialMode={authInitialMode}
    inviteRequired={data.inviteRequired}
    message={authMessage}
    onClose={closeAuthModal}
    onSuccess={handleAuthSuccess}
  />
{/if}
