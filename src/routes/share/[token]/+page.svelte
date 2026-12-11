<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { whenLocaleReady } from '$lib/i18n';
  import { orderedFloors } from '$lib/utils/floors';
  import { readProject } from '$lib/utils/projectValidation';
  import { reportLoadingFailure } from '$lib/services/deployment';
  import {
    currentProject,
    loadProject,
    setActiveFloor,
    viewMode,
  } from '$lib/stores/project';
  import { viewOnly } from '$lib/stores/viewOnly';
  import { fetchAuthSession, type ClientAuthUser } from '$lib/layoutstudio/client/auth';
  import {
    cloneSharedProjectByToken,
    fetchSharedProjectByToken,
  } from '$lib/layoutstudio/client/shareAndTemplate';
  import AuthModal from '$lib/layoutstudio/components/AuthModal.svelte';
  import FloorPlanCanvas from '$lib/components/editor/FloorPlanCanvas.svelte';
  import PropertiesPanel from '$lib/components/sidebar/PropertiesPanel.svelte';
  import PropertiesEmpty from '$lib/components/sidebar/PropertiesEmpty.svelte';
  import type { Floor } from '$lib/models/types';

  let token = $derived(page.params.token ?? '');
  let ready = $state(false);
  let loadError = $state<string | null>(null);
  let ownerName = $state('');
  let shareTitle = $state('');
  let mode = $state<'2d' | '3d'>('2d');
  let floors = $state<Floor[]>([]);
  let activeFloorId = $state('');
  let ThreeViewer: any = $state(null);

  let user = $state<ClientAuthUser | null>(null);
  let inviteRequired = $state(false);
  let authModalOpen = $state(false);
  let pendingClone = $state(false);
  let cloning = $state(false);
  let cloneError = $state<string | null>(null);
  let leavingShare = false;

  function ensureShareTokenOnUploadUrls(raw: unknown, shareToken: string): unknown {
    const clone = structuredClone(raw) as Record<string, unknown>;
    if (!Array.isArray(clone?.floors)) return clone;
    const encoded = encodeURIComponent(shareToken);
    for (const floor of clone.floors) {
      if (!floor || typeof floor !== 'object') continue;
      const bg = (floor as Record<string, unknown>).backgroundImage as
        | Record<string, unknown>
        | undefined;
      if (bg && typeof bg.dataUrl === 'string') {
        if (bg.dataUrl.startsWith('/api/layoutstudio/uploads/') && !bg.dataUrl.includes('share=')) {
          bg.dataUrl = `${bg.dataUrl}?share=${encoded}`;
        }
      }
    }
    return clone;
  }

  $effect(() => {
    if (mode === '3d' && !ThreeViewer) {
      import('$lib/components/viewer3d/ThreeViewer.svelte')
        .then((m) => {
          ThreeViewer = m.default;
        })
        .catch(() => {
          viewMode.set('2d');
          reportLoadingFailure();
        });
    }
  });

  const stopViewMode = viewMode.subscribe((m) => {
    mode = m;
  });
  const stopProject = currentProject.subscribe((p) => {
    if (p) {
      floors = orderedFloors(p.floors).map((entry) => entry.floor);
      activeFloorId = p.activeFloorId;
    }
  });
  const stopForceViewOnly = viewOnly.subscribe((v) => {
    if (!leavingShare && !v) {
      viewOnly.set(true);
    }
  });

  onDestroy(() => {
    leavingShare = true;
    stopViewMode();
    stopProject();
    stopForceViewOnly();
    viewOnly.set(false);
  });

  onMount(async () => {
    viewOnly.set(true);
    viewMode.set('2d');

    try {
      const [, session, share] = await Promise.all([
        whenLocaleReady(),
        fetchAuthSession(),
        fetchSharedProjectByToken(token),
      ]);
      user = session.user;
      inviteRequired = session.inviteRequired;
      ownerName = share.ownerName;
      shareTitle = share.name;

      const project = readProject(ensureShareTokenOnUploadUrls(share.data, token));
      loadProject(project);
      ready = true;
    } catch (err) {
      loadError = err instanceof Error ? err.message : '공유된 도면을 불러오지 못했습니다.';
    }
  });

  async function performClone() {
    if (cloning) return;
    cloning = true;
    cloneError = null;
    try {
      const cloned = await cloneSharedProjectByToken(token);
      leavingShare = true;
      viewOnly.set(false);
      await goto(resolve(`/editor?id=${encodeURIComponent(cloned.id)}`));
    } catch (err) {
      cloneError = err instanceof Error ? err.message : '프로젝트 복제에 실패했습니다.';
      if (cloneError.includes('로그인')) {
        pendingClone = true;
        authModalOpen = true;
      }
    } finally {
      cloning = false;
    }
  }

  function handleCloneClick() {
    cloneError = null;
    if (!user) {
      pendingClone = true;
      authModalOpen = true;
      return;
    }
    void performClone();
  }

  async function handleAuthSuccess(loggedInUser: ClientAuthUser) {
    user = loggedInUser;
    authModalOpen = false;
    if (pendingClone) {
      pendingClone = false;
      await performClone();
    }
  }
</script>

<AuthModal
  open={authModalOpen}
  {inviteRequired}
  message={pendingClone ? '공유된 도면을 내 프로젝트로 복제하려면 로그인해 주세요.' : null}
  onClose={() => {
    authModalOpen = false;
    pendingClone = false;
  }}
  onSuccess={handleAuthSuccess}
/>

{#if ready}
  <div class="flex h-screen flex-col overflow-hidden">
    <header class="flex flex-wrap items-center justify-between gap-3 bg-slate-900 px-4 py-2.5 text-white shadow-sm shrink-0">
      <div class="flex min-w-0 items-center gap-3">
        <a
          href={resolve('/')}
          class="shrink-0 rounded-md border border-white/20 px-2.5 py-1 text-xs font-semibold text-white/85 hover:bg-white/10"
        >
          LayoutStudio SPACE
        </a>
        <a
          href={resolve('/space')}
          class="hidden sm:inline-block shrink-0 rounded-md border border-white/20 px-2.5 py-1 text-xs font-semibold text-white/85 hover:bg-white/10"
        >
          내 SPACE
        </a>
        <span class="shrink-0 rounded-full bg-amber-300 px-2.5 py-0.5 text-[11px] font-bold text-slate-900">
          읽기 전용 공유 미리보기
        </span>
        <div class="min-w-0">
          <h1 class="truncate text-sm font-bold">{shareTitle}</h1>
          {#if ownerName}
            <p class="truncate text-[11px] text-white/60">공유자: {ownerName}</p>
          {/if}
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        {#if floors.length > 1}
          <select
            aria-label="층 선택"
            value={activeFloorId}
            onchange={(e) => setActiveFloor(e.currentTarget.value)}
            class="rounded bg-slate-800 px-2.5 py-1 text-xs text-white border border-slate-600"
          >
            {#each floors as fl (fl.id)}
              <option value={fl.id}>{fl.name}</option>
            {/each}
          </select>
        {/if}

        <div class="flex rounded-full bg-white/15 p-0.5">
          <button
            type="button"
            onclick={() => viewMode.set('2d')}
            class="rounded-full px-3 py-1 text-xs font-semibold transition-colors {mode === '2d'
              ? 'bg-white text-slate-800'
              : 'text-white/80 hover:text-white'}"
          >
            2D
          </button>
          <button
            type="button"
            onclick={() => viewMode.set('3d')}
            class="rounded-full px-3 py-1 text-xs font-semibold transition-colors {mode === '3d'
              ? 'bg-white text-slate-800'
              : 'text-white/80 hover:text-white'}"
          >
            3D
          </button>
        </div>

        <button
          type="button"
          disabled={cloning}
          onclick={handleCloneClick}
          class="rounded-lg bg-blue-500 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-600 disabled:opacity-50"
        >
          {cloning ? '복제 중…' : '내 프로젝트로 복제하기'}
        </button>
      </div>
    </header>

    {#if cloneError}
      <div role="alert" class="border-b border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-800">
        {cloneError}
      </div>
    {/if}

    <div class="flex flex-1 overflow-hidden isolate">
      <div class="relative min-w-0 flex-1">
        {#if mode === '2d'}
          <FloorPlanCanvas />
        {:else if ThreeViewer}
          <ThreeViewer />
        {:else}
          <div class="flex h-full items-center justify-center text-sm text-slate-400">
            3D 뷰어를 불러오는 중…
          </div>
        {/if}
      </div>
      <PropertiesPanel is3D={mode === '3d'} />
      <PropertiesEmpty is3D={mode === '3d'} />
    </div>
  </div>
{:else}
  <div class="flex h-screen flex-col items-center justify-center gap-4 bg-gray-50 px-6 text-center">
    {#if loadError}
      <p role="alert" class="max-w-md text-sm font-medium text-red-700">{loadError}</p>
      <div class="flex flex-wrap items-center justify-center gap-2">
        <a
          href={resolve('/')}
          class="rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
        >
          랜딩 페이지로 돌아가기
        </a>
        <a
          href={resolve('/space')}
          class="rounded-lg border border-gray-300 bg-white px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
        >
          내 SPACE로 이동
        </a>
      </div>
    {:else}
      <div class="h-8 w-8 animate-spin rounded-full border-4 border-blue-500 border-t-transparent" aria-hidden="true"></div>
      <p class="text-sm text-gray-500">공유된 도면을 불러오는 중…</p>
    {/if}
  </div>
{/if}
