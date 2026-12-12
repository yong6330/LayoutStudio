<script lang="ts">
  import { onMount } from 'svelte';
  import { get } from 'svelte/store';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import type { Project } from '$lib/models/types';
  import { currentProject, loadProject } from '$lib/stores/project';
  import {
    lastSavedAt,
    markClean,
    saveConflict,
    saveCurrentAsCopy,
    saveError,
    saveState,
  } from '$lib/stores/saveStatus';
  import { getActiveServerStore, localStore, ProjectConflictError, storageErrorMessage } from '$lib/services/datastore';
  import { modalDialog, reconcileNativeClose } from '$lib/utils/modalDialog';
  import { fetchAuthSession, logoutAccount, type ClientAuthUser } from '$lib/layoutstudio/client/auth';
  import {
    computeProjectAreaSqm,
    createProjectShareLink,
    publishVectorTemplate,
  } from '$lib/layoutstudio/client/shareAndTemplate';
  import ApartmentRegisterDialog from './ApartmentRegisterDialog.svelte';
  import AuthModal from './AuthModal.svelte';
  import ConflictDialog from './ConflictDialog.svelte';

  let user = $state<ClientAuthUser | null>(null);
  let inviteRequired = $state(false);
  let authChecked = $state(false);
  let authModalOpen = $state(false);
  let pendingAction = $state<'share' | 'publish' | 'apartment' | null>(null);

  // Apartment floorplan register dialog state
  let apartmentDialogOpen = $state(false);
  let aptPrefill = $state<{
    aptId: string;
    aptName: string;
    areaLabel: string;
    areaSqm: number | null;
  }>({ aptId: '', aptName: '', areaLabel: '', areaSqm: null });

  // Share dialog state
  let shareDialogOpen = $state(false);
  let shareBusy = $state(false);
  let shareUrl = $state('');
  let shareError = $state<string | null>(null);
  let shareCopied = $state(false);

  // Publish shared template dialog state
  let publishDialogOpen = $state(false);
  let publishBusy = $state(false);
  let templateName = $state('');
  let templateArea = $state('');
  let templateDescription = $state('');
  let publishError = $state<string | null>(null);
  let publishDone = $state(false);

  // Conflict dialog state
  let conflictDismissed = $state(false);
  let conflictBusy = $state(false);
  let conflictError = $state<string | null>(null);
  let conflictServerVersion = $state<number | null>(null);
  let conflictServerUpdatedAt = $state<string | null>(null);
  let lastConflictActive = false;

  // Recovery draft state
  let recoveryDraft = $state<Project | null>(null);

  $effect(() => {
    const active = $saveConflict;
    if (active && !lastConflictActive) {
      conflictDismissed = false;
      conflictError = null;
      const project = $currentProject;
      if (user && project) {
        void loadConflictMetadata(project.id);
      }
    }
    lastConflictActive = active;
  });

  async function loadConflictMetadata(projectId: string) {
    try {
      const res = await fetch(`/api/layoutstudio/projects/${encodeURIComponent(projectId)}`, {
        credentials: 'same-origin',
      });
      if (res.status === 404) {
        conflictServerVersion = 0;
        conflictServerUpdatedAt = null;
        return;
      }
      if (!res.ok) return;
      const body = (await res.json()) as {
        project?: { version?: number; updatedAt?: string | null };
      };
      conflictServerVersion =
        typeof body.project?.version === 'number' ? body.project.version : null;
      conflictServerUpdatedAt = body.project?.updatedAt ?? null;
    } catch {
      /* ignore metadata probe failure */
    }
  }

  onMount(async () => {
    const session = await fetchAuthSession();
    user = session.user;
    inviteRequired = session.inviteRequired;
    authChecked = true;

    const project = get(currentProject);
    if (session.user && project) {
      try {
        const store = await getActiveServerStore();
        const draft = store.getRecoveryDraft(project.id);
        if (draft && new Date(draft.updatedAt).getTime() > new Date(project.updatedAt).getTime()) {
          recoveryDraft = draft;
        }
      } catch {
        /* ignore draft check failure */
      }
    }
  });

  async function ensureProjectSavedOnServer(project: Project): Promise<boolean> {
    if (get(saveState) === 'saved' && (await localStore.has(project.id))) {
      return true;
    }
    try {
      await localStore.save(project);
      markClean();
      lastSavedAt.set(new Date());
      return true;
    } catch (err) {
      if (err instanceof ProjectConflictError) {
        shareDialogOpen = false;
        saveError.set(storageErrorMessage(err));
        saveConflict.set(true);
      } else {
        shareError = storageErrorMessage(err);
      }
      return false;
    }
  }

  async function openShareDialog() {
    const project = get(currentProject);
    if (!project) return;
    if (!user) {
      pendingAction = 'share';
      authModalOpen = true;
      return;
    }

    shareDialogOpen = true;
    shareBusy = true;
    shareUrl = '';
    shareError = null;
    shareCopied = false;

    try {
      const saved = await ensureProjectSavedOnServer(project);
      if (!saved) {
        if (!shareError) shareError = '프로젝트 저장 충돌을 먼저 해결해 주세요.';
        return;
      }
      const created = await createProjectShareLink(project.id);
      shareUrl = `${window.location.origin}${created.url}`;
    } catch (err) {
      shareError = err instanceof Error ? err.message : '공유 링크를 생성하지 못했습니다.';
    } finally {
      shareBusy = false;
    }
  }

  function openApartmentDialog() {
    const project = get(currentProject);
    if (!project) return;
    if (!user) {
      pendingAction = 'apartment';
      authModalOpen = true;
      return;
    }

    const params =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const rawSqm = params?.get('areaSqm')?.trim() ?? '';
    const parsedSqm = rawSqm ? Number(rawSqm) : NaN;
    aptPrefill = {
      aptId: params?.get('aptId')?.trim() ?? '',
      aptName: params?.get('aptName')?.trim() ?? '',
      areaLabel: params?.get('areaLabel')?.trim() ?? '',
      areaSqm: Number.isFinite(parsedSqm) && parsedSqm > 0 ? parsedSqm : null,
    };
    apartmentDialogOpen = true;
  }

  function openPublishDialog() {
    const project = get(currentProject);
    if (!project) return;
    if (!user) {
      pendingAction = 'publish';
      authModalOpen = true;
      return;
    }

    templateName = project.name || '내 평면도 템플릿';
    const area = computeProjectAreaSqm(project);
    templateArea = area !== null ? String(area) : '';
    templateDescription = '';
    publishError = null;
    publishDone = false;
    publishDialogOpen = true;
  }

  async function submitPublishTemplate(event: Event) {
    event.preventDefault();
    const project = get(currentProject);
    if (!project || publishBusy) return;

    const trimmedName = templateName.trim();
    if (!trimmedName) {
      publishError = '템플릿 이름을 입력해 주세요.';
      return;
    }

    let areaSqm: number | null = null;
    if (templateArea.trim()) {
      const parsed = Number(templateArea.trim());
      if (!Number.isFinite(parsed) || parsed <= 0) {
        publishError = '전용면적(㎡)은 0보다 큰 숫자로 입력해 주세요.';
        return;
      }
      areaSqm = parsed;
    }

    publishBusy = true;
    publishError = null;
    try {
      await publishVectorTemplate({
        name: trimmedName,
        areaSqm,
        description: templateDescription.trim() || null,
        project,
      });
      publishDone = true;
    } catch (err) {
      publishError = err instanceof Error ? err.message : '공유 템플릿 공개에 실패했습니다.';
    } finally {
      publishBusy = false;
    }
  }

  async function copyShareUrl() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      shareCopied = true;
    } catch {
      shareCopied = false;
    }
  }

  async function handleAuthSuccess(loggedInUser: ClientAuthUser) {
    user = loggedInUser;
    authModalOpen = false;
    const action = pendingAction;
    pendingAction = null;

    if (action === 'share') {
      await openShareDialog();
    } else if (action === 'publish') {
      openPublishDialog();
    } else if (action === 'apartment') {
      openApartmentDialog();
    }
  }

  async function handleLogout() {
    const project = get(currentProject);
    if (user && project && get(saveState) !== 'saved') {
      await localStore.save(project).catch(() => {});
      markClean();
    }
    await logoutAccount();
    user = null;
    recoveryDraft = null;
    markClean();
    await goto(resolve('/'), { invalidateAll: true });
  }

  async function handleConflictLoadLatest() {
    const project = get(currentProject);
    if (!project || conflictBusy) return;
    conflictBusy = true;
    conflictError = null;
    try {
      const latest = await localStore.load(project.id);
      if (!latest) {
        conflictError = '서버에서 프로젝트가 삭제되어 불러올 수 없습니다. 사본으로 저장해 주세요.';
        return;
      }
      if (user) {
        (await getActiveServerStore()).clearRecoveryDraft(project.id);
      }
      loadProject(latest);
      markClean();
      lastSavedAt.set(new Date());
      conflictDismissed = false;
    } catch (err) {
      conflictError = err instanceof Error ? err.message : '최신 버전을 불러오지 못했습니다.';
    } finally {
      conflictBusy = false;
    }
  }

  async function handleConflictSaveAsCopy() {
    if (conflictBusy) return;
    conflictBusy = true;
    conflictError = null;
    try {
      const ok = await saveCurrentAsCopy();
      if (!ok) {
        conflictError = get(saveError) ?? '사본을 저장하지 못했습니다.';
      }
    } finally {
      conflictBusy = false;
    }
  }

  async function handleConflictOverwrite() {
    const project = get(currentProject);
    if (!project || conflictBusy) return;
    conflictBusy = true;
    conflictError = null;
    try {
      if (user) {
        const store = await getActiveServerStore();
        await store.forceSave(structuredClone(project));
      } else {
        const snapshot = structuredClone(project);
        snapshot.updatedAt = new Date();
        await localStore.load(snapshot.id);
        await localStore.save(snapshot);
        loadProject(snapshot);
      }
      markClean();
      lastSavedAt.set(new Date());
      conflictDismissed = false;
    } catch (err) {
      conflictError = err instanceof Error ? err.message : '덮어쓰기에 실패했습니다.';
    } finally {
      conflictBusy = false;
    }
  }

  async function applyRecoveryDraft() {
    if (!recoveryDraft) return;
    const draft = recoveryDraft;
    loadProject(draft);
    recoveryDraft = null;
    if (user) {
      (await getActiveServerStore()).clearRecoveryDraft(draft.id);
    }
  }

  async function dismissRecoveryDraft() {
    const draft = recoveryDraft;
    recoveryDraft = null;
    if (draft && user) {
      (await getActiveServerStore()).clearRecoveryDraft(draft.id);
    }
  }
</script>

<div class="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-slate-700 bg-slate-900 px-4 text-xs text-white whitespace-nowrap overflow-x-auto">
  <div class="flex items-center gap-2 shrink-0">
    {#if authChecked}
      {#if user}
        <span class="font-medium text-emerald-300" title={user.email ?? user.nickname}>● {user.nickname}</span>
        <button
          type="button"
          onclick={handleLogout}
          class="rounded border border-white/20 px-2 py-0.5 text-[11px] text-white/80 hover:bg-white/10"
        >
          로그아웃
        </button>
      {:else}
        <span class="text-white/60">로컬 저장</span>
        <button
          type="button"
          onclick={() => {
            pendingAction = null;
            authModalOpen = true;
          }}
          class="rounded bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-white/25"
        >
          로그인 / 회원가입
        </button>
      {/if}
    {/if}

    {#if user && $saveConflict && conflictDismissed}
      <button
        type="button"
        onclick={() => (conflictDismissed = false)}
        class="rounded bg-amber-300 px-2 py-0.5 text-[11px] font-bold text-slate-900 hover:bg-amber-200"
      >
        충돌 해결
      </button>
    {/if}

    {#if recoveryDraft}
      <div class="flex items-center gap-1.5 rounded bg-amber-950/70 px-2 py-0.5 text-[11px] text-amber-200 border border-amber-700">
        <span>임시 복구 초안 있음</span>
        <button type="button" onclick={applyRecoveryDraft} class="font-semibold underline">복구</button>
        <button type="button" onclick={dismissRecoveryDraft} class="opacity-80 hover:opacity-100">무시</button>
      </div>
    {/if}
  </div>

  <div class="flex items-center gap-2 shrink-0">
    <button
      type="button"
      onclick={openShareDialog}
      class="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-blue-500"
    >
      공유 링크
    </button>
    <button
      type="button"
      onclick={openApartmentDialog}
      class="inline-flex items-center gap-1 rounded border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/30"
    >
      아파트 도면 등록
    </button>
    <button
      type="button"
      onclick={openPublishDialog}
      class="inline-flex items-center gap-1 rounded border border-white/25 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-white/20"
    >
      공유 템플릿으로 공개(배경 이미지 자동 제외)
    </button>
    <a
      href={resolve('/')}
      class="hidden md:inline-block rounded px-2 py-1 text-[11px] text-white/75 hover:bg-white/10 hover:text-white"
    >
      랜딩 페이지
    </a>
    <a
      href={resolve('/about')}
      class="hidden sm:inline-block rounded px-2 py-1 text-[11px] text-white/75 hover:bg-white/10 hover:text-white"
    >
      이용안내
    </a>
  </div>
</div>

<AuthModal
  open={authModalOpen}
  {inviteRequired}
  message={pendingAction === 'share'
    ? '공유 링크를 만들려면 로그인해 주세요.'
    : pendingAction === 'publish'
      ? '공유 템플릿으로 공개하려면 로그인해 주세요.'
      : pendingAction === 'apartment'
        ? '아파트 단지 도면으로 등록하려면 로그인해 주세요.'
        : null}
  onClose={() => {
    authModalOpen = false;
    pendingAction = null;
  }}
  onSuccess={handleAuthSuccess}
/>

<ConflictDialog
  open={Boolean(user) && $saveConflict && !conflictDismissed}
  projectName={$currentProject?.name ?? ''}
  serverVersion={conflictServerVersion}
  serverUpdatedAt={conflictServerUpdatedAt}
  busy={conflictBusy}
  error={conflictError}
  onLoadLatest={handleConflictLoadLatest}
  onSaveAsCopy={handleConflictSaveAsCopy}
  onOverwrite={handleConflictOverwrite}
  onClose={() => (conflictDismissed = true)}
/>

<ApartmentRegisterDialog
  open={apartmentDialogOpen}
  project={$currentProject}
  initialAptId={aptPrefill.aptId}
  initialAptName={aptPrefill.aptName}
  initialAreaLabel={aptPrefill.areaLabel}
  initialAreaSqm={aptPrefill.areaSqm}
  onClose={() => (apartmentDialogOpen = false)}
/>

{#if shareDialogOpen}
  <dialog
    use:modalDialog
    aria-labelledby="ls-share-dialog-title"
    oncancel={(e) => {
      if (shareBusy) e.preventDefault();
      else shareDialogOpen = false;
    }}
    onclose={(e) => reconcileNativeClose(e, shareBusy, () => (shareDialogOpen = false))}
    class="m-auto w-[30rem] max-w-[calc(100vw-2rem)] rounded-2xl bg-white p-5 text-slate-800 shadow-2xl backdrop:bg-black/50"
  >
    <div class="flex items-start justify-between gap-3">
      <div>
        <h2 id="ls-share-dialog-title" class="text-lg font-bold text-gray-900">읽기 전용 공유 링크</h2>
        <p class="mt-1 text-xs text-gray-500">
          링크를 가진 사람은 도면을 2D/3D로 미리 보고 자신의 프로젝트로 복제할 수 있습니다.
        </p>
      </div>
      <button
        type="button"
        aria-label="닫기"
        disabled={shareBusy}
        onclick={() => (shareDialogOpen = false)}
        class="rounded px-2 py-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
      >
        ✕
      </button>
    </div>

    <div class="mt-4 space-y-3">
      {#if shareBusy}
        <p role="status" class="text-sm text-gray-500">공유 링크를 생성하는 중…</p>
      {:else if shareError}
        <p role="alert" class="rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700">{shareError}</p>
      {:else if shareUrl}
        <div class="flex items-center gap-2">
          <input
            type="text"
            readonly
            value={shareUrl}
            aria-label="공유 링크 URL"
            class="flex-1 rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-xs text-gray-800"
          />
          <button
            type="button"
            onclick={copyShareUrl}
            class="shrink-0 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            {shareCopied ? '복사됨 ✓' : '링크 복사'}
          </button>
        </div>
        <div class="flex items-center justify-between text-xs">
          <a
            href={shareUrl}
            target="_blank"
            rel="noopener noreferrer"
            class="font-semibold text-blue-600 underline"
          >
            새 탭에서 미리보기 ↗
          </a>
          <button
            type="button"
            onclick={() => (shareDialogOpen = false)}
            class="rounded-lg border border-gray-300 px-3 py-1.5 font-semibold text-gray-700 hover:bg-gray-50"
          >
            닫기
          </button>
        </div>
      {/if}
    </div>
  </dialog>
{/if}

{#if publishDialogOpen}
  <dialog
    use:modalDialog
    aria-labelledby="ls-publish-template-title"
    oncancel={(e) => {
      if (publishBusy) e.preventDefault();
      else publishDialogOpen = false;
    }}
    onclose={(e) => reconcileNativeClose(e, publishBusy, () => (publishDialogOpen = false))}
    class="m-auto w-[30rem] max-w-[calc(100vw-2rem)] rounded-2xl bg-white p-5 text-slate-800 shadow-2xl backdrop:bg-black/50"
  >
    <div class="flex items-start justify-between gap-3">
      <div>
        <h2 id="ls-publish-template-title" class="text-lg font-bold text-gray-900">
          공유 템플릿으로 공개 (배경 이미지 자동 제외)
        </h2>
        <p class="mt-1 text-xs text-gray-500">
          내 SPACE의 공유 템플릿 갤러리에 벡터 평면도를 등록합니다.
        </p>
      </div>
      <button
        type="button"
        aria-label="닫기"
        disabled={publishBusy}
        onclick={() => (publishDialogOpen = false)}
        class="rounded px-2 py-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
      >
        ✕
      </button>
    </div>

    <div class="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
      개인정보 및 저작권 보호를 위해 업로드한 배경 도면 이미지와 항목 사진은 자동으로 제외되고, 벽·문·창문·가구 벡터 구조만 공개됩니다.
    </div>

    {#if publishDone}
      <div class="mt-4 space-y-4">
        <p role="status" class="rounded-lg bg-green-50 p-3 text-sm font-medium text-green-700">
          공유 템플릿 갤러리에 공개되었습니다!
        </p>
        <div class="flex items-center justify-end gap-2">
          <a
            href={resolve('/space')}
            class="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
          >
            내 SPACE에서 보기
          </a>
          <button
            type="button"
            onclick={() => (publishDialogOpen = false)}
            class="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            닫기
          </button>
        </div>
      </div>
    {:else}
      <form onsubmit={submitPublishTemplate} class="mt-4 space-y-3">
        <div>
          <label for="ls-tpl-name" class="block text-xs font-semibold text-gray-700">템플릿 이름</label>
          <input
            id="ls-tpl-name"
            type="text"
            bind:value={templateName}
            maxlength={120}
            required
            disabled={publishBusy}
            class="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-blue-500"
          />
        </div>

        <div>
          <label for="ls-tpl-area" class="block text-xs font-semibold text-gray-700">전용면적 (㎡, 선택)</label>
          <input
            id="ls-tpl-area"
            type="number"
            step="0.1"
            min="1"
            max="100000"
            bind:value={templateArea}
            disabled={publishBusy}
            placeholder="예: 84.9"
            class="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-blue-500"
          />
        </div>

        <div>
          <label for="ls-tpl-desc" class="block text-xs font-semibold text-gray-700">설명 (선택)</label>
          <textarea
            id="ls-tpl-desc"
            rows={2}
            maxlength={500}
            bind:value={templateDescription}
            disabled={publishBusy}
            placeholder="구조나 가구 배치 특징을 간단히 적어주세요."
            class="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-blue-500"
          ></textarea>
        </div>

        {#if publishError}
          <p role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {publishError}
          </p>
        {/if}

        <div class="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onclick={() => (publishDialogOpen = false)}
            disabled={publishBusy}
            class="rounded-lg border border-gray-300 px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
          >
            취소
          </button>
          <button
            type="submit"
            disabled={publishBusy}
            class="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {publishBusy ? '공개 중…' : '템플릿 공개'}
          </button>
        </div>
      </form>
    {/if}
  </dialog>
{/if}
