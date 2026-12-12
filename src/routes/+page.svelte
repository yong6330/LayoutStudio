<script lang="ts">
  import { onMount } from 'svelte';
  import { goto, invalidateAll } from '$app/navigation';
  import { asset, resolve } from '$app/paths';
  import { t } from '$lib/i18n';
  import { isEmbedded } from '$lib/embed/session';
  import { fetchAuthSession, logoutAccount, type ClientAuthUser } from '$lib/layoutstudio/client/auth';
  import LandingPage from '$lib/layoutstudio/components/LandingPage.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  let embeddedFrame = $state(false);
  let localUser = $state<ClientAuthUser | null | undefined>(undefined);
  const user = $derived(localUser !== undefined ? localUser : data.user);

  onMount(async () => {
    if (isEmbedded()) {
      embeddedFrame = true;
      void goto(resolve('/editor?embed=1'), { replaceState: true });
      return;
    }

    const session = await fetchAuthSession();
    localUser = session.user;
  });

  async function handleLogout() {
    await logoutAccount();
    localUser = null;
    await invalidateAll();
  }
</script>

<svelte:head>
  <title>LayoutStudio</title>
  <meta
    name="description"
    content="도면을 실측 공간으로, 가구 배치는 현실적으로. 2D 실측 편집과 3D 미리보기, 한국 아파트 평형, 기기 간 클라우드 동기화와 모바일 편집을 지원하는 LayoutStudio입니다."
  />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="LayoutStudio" />
  <meta
    property="og:description"
    content="도면을 실측 공간으로, 가구 배치는 현실적으로. 2D 실측 편집과 3D 미리보기를 브라우저에서."
  />
  <meta property="og:url" content="https://layoutstudio.onestudio.kr/" />
  <meta property="og:image" content="https://layoutstudio.onestudio.kr/assets/preview-image.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:site_name" content="LayoutStudio" />

  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="LayoutStudio" />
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
  <LandingPage {user} onLogout={handleLogout} />
{/if}
