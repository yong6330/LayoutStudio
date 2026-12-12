<script lang="ts">
  import { onMount, onDestroy, tick } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { t, locale, translate, languageTag, type Locale } from '$lib/i18n';
  import { projectServiceMessage } from '$lib/i18n/projectServiceMessages';
  import { modalDialog, reconcileNativeClose } from '$lib/utils/modalDialog';
  import { localStore, storageErrorMessage, downloadLibraryBackup } from '$lib/services/datastore';
  import { openProject } from '$lib/services/projectOpening';
  import { createDefaultProject } from '$lib/stores/project';
  import { readProject } from '$lib/utils/projectValidation';
  import { isLibraryBackup, LibraryBackupFileError } from '$lib/services/libraryRestore';
  import { createProjectFromRoomPlan, extractRoomJsonFromZip, isRoomPlanJson } from '$lib/utils/roomplanImport';
  import { interchangeProjectName } from '$lib/utils/interchange';
  import { koreanApartmentTemplates } from '$lib/layoutstudio/koreanTemplates';
  import { convertLegacyLayoutstudioJson, isLegacyLayoutstudioJson } from '$lib/layoutstudio/client/legacyImport';
  import { fetchAuthSession, logoutAccount, type ClientAuthUser } from '$lib/layoutstudio/client/auth';
  import {
    createProjectWithBackgroundUpload,
    deleteSharedTemplateById,
    fetchSharedTemplateById,
    fetchTemplatesCatalog,
    type SharedTemplateSummary,
  } from '$lib/layoutstudio/client/shareAndTemplate';
  import { vectorizeAndCreateProject } from '$lib/layoutstudio/client/apartments';
  import ApartmentSearchSection from './ApartmentSearchSection.svelte';
  import AuthModal from './AuthModal.svelte';
  import LegalFooter from './LegalFooter.svelte';
  import NoticePopupQueue from './NoticePopupQueue.svelte';
  import LibraryRestoreDialog from '$lib/components/LibraryRestoreDialog.svelte';
  import ProjectPackageDialog from '$lib/components/ProjectPackageDialog.svelte';
  import LibraryStorageNote from '$lib/components/LibraryStorageNote.svelte';
  import ProjectActionsMenu from '$lib/components/ProjectActionsMenu.svelte';

  let { initialUser = null }: { initialUser?: ClientAuthUser | null } = $props();

  const openingLifetime = new AbortController();
  onDestroy(() => openingLifetime.abort());

  let localUser = $state<ClientAuthUser | null | undefined>(undefined);
  const user = $derived(localUser !== undefined ? localUser : initialUser);
  let inviteRequired = $state(false);
  let authChecked = $state(false);
  let authModalOpen = $state(false);

  let projects = $state<{ id: string; name: string; updatedAt: string }[]>([]);
  let thumbnails = $state<Record<string, string | null>>({});
  let sharedTemplates = $state<SharedTemplateSummary[]>([]);
  let templatesLoading = $state(true);
  let loading = $state(true);
  let libraryError = $state<string | null>(null);
  let actionNotice = $state<string | null>(null);
  let busyMessage = $state<string | null>(null);
  let duplicating = $state(false);
  let duplicatedId = $state<string | null>(null);
  let duplicateStatus = $state<HTMLElement | undefined>();
  let libraryAlert = $state<HTMLElement | undefined>();

  let restoreOpen = $state(false);
  let restoreFile = $state.raw<File | null>(null);
  let packageOpen = $state(false);
  let actionDialog = $state<{ type: 'rename' | 'delete'; id: string; name: string } | null>(null);
  let renameValue = $state('');
  let actionError = $state<string | null>(null);
  let actionBusy = $state(false);

  let imageFileInput: HTMLInputElement;
  let vectorizeFileInput: HTMLInputElement;
  let jsonFileInput: HTMLInputElement;

  async function withLibraryError(action: () => Promise<void>) {
    try {
      await action();
      libraryError = null;
    } catch (error) {
      libraryError = storageErrorMessage(error);
    }
  }

  async function refreshProjects() {
    loading = true;
    try {
      const list = await localStore.list();
      list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      projects = list;
      thumbnails = await localStore.getThumbnails();
    } finally {
      loading = false;
    }
  }

  async function refreshSharedTemplates() {
    templatesLoading = true;
    try {
      const res = await fetchTemplatesCatalog();
      sharedTemplates = res.templates;
    } catch {
      sharedTemplates = [];
    } finally {
      templatesLoading = false;
    }
  }

  onMount(async () => {
    const session = await fetchAuthSession();
    localUser = session.user;
    inviteRequired = session.inviteRequired;
    authChecked = true;
    if (!session.user) {
      await goto(`${resolve('/login')}?next=${encodeURIComponent('/space')}`, { replaceState: true });
      return;
    }
    await Promise.all([withLibraryError(refreshProjects), refreshSharedTemplates()]);
  });

  async function handleAuthSuccess(loggedInUser: ClientAuthUser) {
    localUser = loggedInUser;
    authModalOpen = false;
    actionNotice = null;
    await withLibraryError(refreshProjects);
  }

  async function handleLogout() {
    await logoutAccount();
    localUser = null;
    await goto(resolve('/'), { invalidateAll: true });
  }

  async function startFromFactory(create: () => unknown) {
    if (busyMessage) return;
    actionNotice = null;
    busyMessage = '도면을 여는 중…';
    try {
      await withLibraryError(async () => {
        const project = await openProject(create, 'new', openingLifetime.signal);
        if (!project) return;
        await goto(resolve(`/editor?id=${encodeURIComponent(project.id)}`));
      });
    } finally {
      busyMessage = null;
    }
  }

  async function startFromSharedTemplate(tpl: SharedTemplateSummary) {
    if (busyMessage) return;
    actionNotice = null;
    busyMessage = '공유 템플릿을 불러오는 중…';
    try {
      const record = await fetchSharedTemplateById(tpl.id);
      const prepared = readProject(record.project);
      prepared.id =
        globalThis.crypto?.randomUUID?.() ??
        `tpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      prepared.name = record.name || prepared.name;
      prepared.createdAt = new Date();
      prepared.updatedAt = new Date();
      const project = await openProject(() => prepared, 'new', openingLifetime.signal);
      if (project) {
        await goto(resolve(`/editor?id=${encodeURIComponent(project.id)}`));
      }
    } catch (err) {
      actionNotice = err instanceof Error ? err.message : '공유 템플릿을 열지 못했습니다.';
    } finally {
      busyMessage = null;
    }
  }

  async function removeSharedTemplate(id: string) {
    try {
      await deleteSharedTemplateById(id);
      sharedTemplates = sharedTemplates.filter((tpl) => tpl.id !== id);
    } catch (err) {
      actionNotice = err instanceof Error ? err.message : '공유 템플릿을 삭제하지 못했습니다.';
    }
  }

  async function onImageSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || busyMessage) return;

    actionNotice = null;
    busyMessage = '도면 이미지를 업로드하고 편집기를 여는 중…';
    try {
      const project = await createProjectWithBackgroundUpload(file, Boolean(user));
      await goto(resolve(`/editor?id=${encodeURIComponent(project.id)}&fit=1`));
    } catch (err) {
      actionNotice = err instanceof Error ? err.message : '도면 이미지를 불러오지 못했습니다.';
    } finally {
      busyMessage = null;
    }
  }

  async function onVectorizeSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || busyMessage) return;

    actionNotice = null;
    busyMessage = '도면에서 벽·방 구조를 추출하는 중...';
    try {
      const baseName = file.name.replace(/\.[^.]+$/, '').trim() || undefined;
      const result = await vectorizeAndCreateProject({ file, name: baseName });
      await goto(`${resolve('/editor')}?id=${encodeURIComponent(result.projectId)}`);
    } catch (err) {
      actionNotice = err instanceof Error ? err.message : '도면 이미지를 AI 벡터 도면으로 변환하지 못했습니다.';
    } finally {
      busyMessage = null;
    }
  }

  async function onJsonSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || busyMessage) return;

    actionNotice = null;
    busyMessage = 'JSON 도면을 변환하고 불러오는 중…';
    try {
      const project = await openProject(
        async () => {
          const parsed = /\.zip$/i.test(file.name)
            ? await extractRoomJsonFromZip(file)
            : (JSON.parse(await file.text()) as unknown);
          if (isLibraryBackup(parsed)) throw new LibraryBackupFileError();
          if (isLegacyLayoutstudioJson(parsed)) return convertLegacyLayoutstudioJson(parsed);
          if (isRoomPlanJson(parsed)) {
            return createProjectFromRoomPlan(
              parsed,
              interchangeProjectName(parsed, file.name.replace(/\.(json|zip)$/i, ''))
            );
          }
          return parsed;
        },
        'import',
        openingLifetime.signal
      );
      if (project) {
        await goto(resolve(`/editor?id=${encodeURIComponent(project.id)}`));
      }
    } catch (err) {
      if (err instanceof LibraryBackupFileError) {
        restoreFile = file;
        restoreOpen = true;
        return;
      }
      actionNotice = err instanceof Error ? err.message : 'JSON 파일을 가져오지 못했습니다.';
    } finally {
      busyMessage = null;
    }
  }

  async function duplicateProject(id: string) {
    if (duplicating) return;
    duplicating = true;
    duplicatedId = null;
    let copyId: string | null = null;
    await withLibraryError(async () => {
      const dup = await localStore.duplicate(id);
      if (!dup) throw new Error($t('library.gone'));
      copyId = dup.id;
    });
    if (!libraryError) await withLibraryError(refreshProjects);
    duplicating = false;
    duplicatedId = copyId;
    await tick();
    (libraryError ? libraryAlert : duplicateStatus)?.scrollIntoView?.({ block: 'nearest' });
  }

  function openAction(type: 'rename' | 'delete', project: { id: string; name: string }) {
    actionDialog = { type, id: project.id, name: project.name || $t('library.untitled') };
    renameValue = project.name;
    actionError = null;
  }

  function closeAction() {
    if (!actionBusy) actionDialog = null;
  }

  async function submitAction() {
    const action = actionDialog;
    const name = renameValue.trim();
    if (!action || actionBusy || (action.type === 'rename' && !name)) return;
    actionBusy = true;
    actionError = null;
    try {
      if (action.type === 'delete') {
        await localStore.delete(action.id);
      } else {
        const project = await localStore.load(action.id);
        if (!project) throw new Error($t('library.goneAction'));
        project.name = name;
        project.updatedAt = new Date();
        await localStore.save(project);
      }
    } catch (error) {
      actionError = storageErrorMessage(error);
      actionBusy = false;
      return;
    }
    actionBusy = false;
    actionDialog = null;
    await withLibraryError(refreshProjects);
  }

  async function backupLibrary() {
    try {
      await downloadLibraryBackup();
    } catch (error) {
      libraryError = storageErrorMessage(error);
    }
  }

  function formatDate(d: string, language: Locale) {
    const date = new Date(d);
    const diffMin = Math.floor((Date.now() - date.getTime()) / 60000);
    if (diffMin < 1) return translate(language, 'library.justNow');
    if (diffMin < 60) return translate(language, 'library.minutes', { count: diffMin });
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return translate(language, 'library.hours', { count: diffHr });
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 7) return translate(language, 'library.days', { count: diffDay });
    return date.toLocaleDateString(languageTag(language));
  }
</script>

<input
  bind:this={imageFileInput}
  type="file"
  accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
  class="hidden"
  onchange={onImageSelected}
/>
<input
  bind:this={vectorizeFileInput}
  type="file"
  accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
  class="hidden"
  onchange={onVectorizeSelected}
/>
<input
  bind:this={jsonFileInput}
  type="file"
  accept=".json,.zip"
  class="hidden"
  onchange={onJsonSelected}
/>

<AuthModal
  open={authModalOpen}
  {inviteRequired}
  onClose={() => (authModalOpen = false)}
  onSuccess={handleAuthSuccess}
/>

{#if user}
  <NoticePopupQueue {user} />
{/if}

{#if restoreOpen}
  <LibraryRestoreDialog
    file={restoreFile}
    onclose={() => (restoreOpen = false)}
    onrestored={async () => {
      await refreshProjects();
      libraryError = null;
    }}
  />
{/if}
{#if packageOpen}
  <ProjectPackageDialog
    onclose={() => (packageOpen = false)}
    onimported={async () => {
      await refreshProjects();
      libraryError = null;
    }}
  />
{/if}

<div class="min-h-screen flex flex-col bg-gray-50">
  <!-- Header -->
  <header class="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-700 text-white shadow-sm">
    <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
      <div>
        <div class="flex items-center gap-2.5">
          <h1 class="text-xl font-bold tracking-tight">LayoutStudio</h1>
          <span class="rounded-full bg-blue-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-blue-200">
            한국형 아파트 2D·3D 플래너
          </span>
        </div>
        <p class="mt-0.5 text-xs text-white/65">
          내 SPACE 워크스페이스에서 표준 평면도 템플릿이나 내 도면 이미지로 바로 가구 배치를 시작하세요.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2.5">
        <a
          href={resolve('/')}
          class="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-medium text-white/85 transition-colors hover:bg-white/10 hover:text-white"
        >
          랜딩 페이지
        </a>
        <a
          href={resolve('/support')}
          class="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-medium text-white/85 transition-colors hover:bg-white/10 hover:text-white"
        >
          고객지원 · 공지
        </a>
        <a
          href={resolve('/about')}
          class="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-medium text-white/85 transition-colors hover:bg-white/10 hover:text-white"
        >
          이용안내 · 정보
        </a>
        {#if authChecked || user}
          {#if user}
            <div class="flex items-center gap-2 rounded-lg bg-white/10 px-3 py-1.5 text-xs">
              <span class="font-semibold text-emerald-300" title={user.email ?? user.nickname}>● {user.nickname}</span>
              <span class="text-white/60">서버 동기화</span>
              <button
                type="button"
                onclick={handleLogout}
                class="ml-1 rounded border border-white/20 px-2 py-0.5 text-[11px] text-white/85 hover:bg-white/15"
              >
                로그아웃
              </button>
            </div>
          {:else}
            <button
              type="button"
              onclick={() => (authModalOpen = true)}
              class="rounded-lg bg-blue-500 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-600"
            >
              로그인 / 회원가입
            </button>
          {/if}
        {/if}
      </div>
    </div>
  </header>

  <main class="mx-auto w-full max-w-6xl flex-1 space-y-10 px-6 py-8">
    <ApartmentSearchSection
      enabled={Boolean(user)}
      disabled={Boolean(busyMessage)}
      openingSignal={openingLifetime.signal}
    />

    <!-- Quick Start Action Strip -->
    <section aria-label="빠른 시작" class="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 class="text-base font-bold text-gray-900">새 공간 만들기</h2>
          <p class="mt-0.5 text-xs text-gray-500">
            도면 이미지를 올려 실측 축척을 맞추거나, 아래 아파트 평면도·기존 JSON 파일로 시작할 수 있습니다.
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={Boolean(busyMessage)}
            onclick={() => imageFileInput.click()}
            class="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-50"
          >
            <span>🖼️</span>
            <span>내 도면 이미지로 시작</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busyMessage)}
            onclick={() => vectorizeFileInput.click()}
            class="inline-flex items-center gap-2 rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-slate-700 disabled:opacity-50"
          >
            <span>✨</span>
            <span>AI 도면 자동 2D/3D 변환</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busyMessage)}
            onclick={() => startFromFactory(() => createDefaultProject())}
            class="inline-flex items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-800 transition-colors hover:bg-gray-50 disabled:opacity-50"
          >
            <span>＋</span>
            <span>빈 도면 시작</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busyMessage)}
            onclick={() => jsonFileInput.click()}
            class="inline-flex items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-800 transition-colors hover:bg-gray-50 disabled:opacity-50"
          >
            <span>📂</span>
            <span>v0.1 JSON 가져오기</span>
          </button>
        </div>
      </div>

      {#if busyMessage}
        <p role="status" class="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700">
          {busyMessage}
        </p>
      {/if}
      {#if actionNotice}
        <p role="alert" class="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
          {actionNotice}
        </p>
      {/if}
    </section>

    <!-- Section 1: Korean Apartment Templates -->
    <section aria-labelledby="ls-apt-templates-heading" class="space-y-4">
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="ls-apt-templates-heading" class="text-lg font-bold text-gray-900">
            한국 아파트 표준 평면도 템플릿
          </h2>
          <p class="text-xs text-gray-500">
            실제 한국 주거 평형과 가구 치수가 반영된 벡터 평면도로 바로 2D/3D 배치를 시작하세요.
          </p>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {#each koreanApartmentTemplates as tpl (tpl.id)}
          <button
            type="button"
            disabled={Boolean(busyMessage)}
            onclick={() => startFromFactory(tpl.create)}
            class="group flex flex-col justify-between rounded-xl border border-gray-200 bg-white p-4 text-left transition-all hover:border-blue-400 hover:bg-blue-50/40 hover:shadow-md disabled:opacity-50"
          >
            <div>
              <div class="flex items-center justify-between gap-2">
                <span class="text-2xl" aria-hidden="true">{tpl.icon}</span>
                <span class="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                  {tpl.area}
                </span>
              </div>
              <h3 class="mt-3 text-sm font-bold text-gray-900 group-hover:text-blue-700">
                {tpl.name}
              </h3>
              <p class="mt-1 text-xs leading-relaxed text-gray-500">{tpl.summaryKo}</p>
            </div>
            <div class="mt-3 flex items-center justify-between border-t border-gray-100 pt-2.5 text-[11px] font-medium text-gray-500">
              <span>{tpl.bayLabel}</span>
              <span class="text-blue-600 group-hover:underline">바로 시작 →</span>
            </div>
          </button>
        {/each}
      </div>
    </section>

    <!-- Section 2: My Projects -->
    <section aria-labelledby="ls-my-projects-heading" class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="ls-my-projects-heading" class="text-lg font-bold text-gray-900">
            내 프로젝트 ({projects.length})
          </h2>
          <p class="text-xs text-gray-500">
            {#if user}
              계정({user.nickname})의 SPACE에 동기화된 프로젝트입니다.
            {:else}
              현재 이 브라우저(IndexedDB)에 저장됩니다. 로그인하면 서버에 동기화됩니다.
            {/if}
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-3 text-xs">
          {#if !user}
            {#if !libraryError}
              <button type="button" class="font-semibold text-blue-600 underline" onclick={backupLibrary}>
                {$t('library.backup')}
              </button>
            {/if}
            <button
              type="button"
              class="font-semibold text-blue-600 underline"
              onclick={() => {
                restoreFile = null;
                restoreOpen = true;
              }}
            >
              {$t('library.restore')}
            </button>
          {/if}
          <button type="button" class="font-semibold text-blue-600 underline" onclick={() => (packageOpen = true)}>
            {$t('library.package')}
          </button>
        </div>
      </div>

      {#if !user}
        <LibraryStorageNote active={projects.length > 0 && !libraryError} />
      {/if}

      {#if duplicating}
        <p role="status" class="text-sm text-gray-500">{$t('library.duplicating')}</p>
      {:else}
        {@const copy = projects.find((project) => project.id === duplicatedId)}
        {#if copy}
          <p role="status" bind:this={duplicateStatus} class="text-sm text-gray-600">
            {$t('library.duplicated', { name: copy.name || $t('library.untitled') })}
          </p>
        {/if}
      {/if}

      {#if libraryError}
        <div role="alert" bind:this={libraryAlert} class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <p>{projectServiceMessage(libraryError, $locale)}</p>
          <div class="mt-3 flex gap-4">
            <button type="button" class="font-semibold underline" onclick={() => withLibraryError(refreshProjects)}>
              {$t('library.retry')}
            </button>
            <button type="button" class="font-semibold underline" onclick={backupLibrary}>
              {$t('library.backup')}
            </button>
          </div>
        </div>
      {/if}

      {#if loading && projects.length === 0}
        <p role="status" class="rounded-xl border border-dashed border-gray-200 bg-white py-10 text-center text-sm text-gray-500">
          {$t('library.loadingSaved')}
        </p>
      {:else if projects.length === 0 && !libraryError}
        <div class="rounded-xl border border-dashed border-gray-300 bg-white py-10 text-center">
          <p class="text-sm font-medium text-gray-500">저장된 프로젝트가 아직 없습니다.</p>
          <p class="mt-1 text-xs text-gray-400">
            위의 한국 아파트 템플릿이나 내 도면 이미지 업로드로 첫 공간을 만들어 보세요.
          </p>
        </div>
      {:else}
        <div class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {#each projects as project (project.id)}
            <div
              class="group relative overflow-hidden rounded-xl border border-gray-200 bg-white transition-all hover:border-gray-300 hover:shadow-lg {project.id ===
              duplicatedId
                ? 'ring-2 ring-blue-400'
                : ''}"
            >
              <a
                href={resolve(`/editor?id=${encodeURIComponent(project.id)}`)}
                aria-label={$t('library.openName', { name: project.name || $t('library.untitled') })}
                class="block"
              >
                <div class="relative aspect-[4/3] overflow-hidden bg-gray-100">
                  {#if Object.hasOwn(thumbnails, project.id) && thumbnails[project.id]}
                    <img src={thumbnails[project.id]} alt="" class="h-full w-full object-contain" />
                  {:else}
                    <div class="flex h-full w-full items-center justify-center text-gray-300">
                      <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2">
                        <rect x="3" y="3" width="18" height="18" rx="2" />
                        <line x1="3" y1="9" x2="21" y2="9" />
                        <line x1="9" y1="21" x2="9" y2="9" />
                      </svg>
                    </div>
                  {/if}
                </div>
              </a>
              <div class="p-4">
                <a href={resolve(`/editor?id=${encodeURIComponent(project.id)}`)} class="block">
                  <h3 class="truncate text-sm font-semibold text-gray-800">
                    {project.name || $t('library.untitled')}
                  </h3>
                </a>
                <p class="mt-1 text-xs text-gray-400">{formatDate(project.updatedAt, $locale)}</p>
              </div>
              <ProjectActionsMenu
                name={project.name}
                disabled={duplicating}
                onaction={(action) => {
                  if (action === 'open') goto(resolve(`/editor?id=${encodeURIComponent(project.id)}`));
                  else if (action === 'duplicate') void duplicateProject(project.id);
                  else openAction(action, project);
                }}
              />
            </div>
          {/each}
        </div>
      {/if}
    </section>

    <!-- Section 3: Vector Shared Templates Gallery -->
    <section aria-labelledby="ls-shared-templates-heading" class="space-y-4">
      <div>
        <h2 id="ls-shared-templates-heading" class="text-lg font-bold text-gray-900">
          공유 템플릿 갤러리 (벡터 전용)
        </h2>
        <p class="text-xs text-gray-500">
          커뮤니티에 공개된 벡터 평면 템플릿입니다. 모든 공개 템플릿은 업로드된 배경 이미지와 사진이 자동 제외됩니다.
        </p>
      </div>

      {#if templatesLoading}
        <p class="text-xs text-gray-500">공유 템플릿을 불러오는 중…</p>
      {:else if sharedTemplates.length === 0}
        <div class="rounded-xl border border-dashed border-gray-300 bg-white px-4 py-8 text-center text-xs text-gray-500">
          아직 공개된 공유 템플릿이 없습니다. 편집기 상단에서 내 도면을 벡터 템플릿으로 공개해 보세요.
        </div>
      {:else}
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {#each sharedTemplates as tpl (tpl.id)}
            <div class="flex flex-col justify-between rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <div>
                <div class="flex items-start justify-between gap-2">
                  <h3 class="text-sm font-bold text-gray-900">{tpl.name}</h3>
                  {#if tpl.areaSqm}
                    <span class="shrink-0 rounded bg-green-50 px-2 py-0.5 text-[11px] font-semibold text-green-700">
                      {tpl.areaSqm}㎡
                    </span>
                  {/if}
                </div>
                <p class="mt-1 text-[11px] text-gray-400">작성자: {tpl.ownerName}</p>
                {#if tpl.description}
                  <p class="mt-2 line-clamp-2 text-xs text-gray-600">{tpl.description}</p>
                {/if}
              </div>
              <div class="mt-4 flex items-center justify-between gap-2 border-t border-gray-100 pt-3">
                <button
                  type="button"
                  disabled={Boolean(busyMessage)}
                  onclick={() => startFromSharedTemplate(tpl)}
                  class="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-700 disabled:opacity-50"
                >
                  이 템플릿으로 시작
                </button>
                {#if user && user.id === tpl.ownerId}
                  <button
                    type="button"
                    onclick={() => removeSharedTemplate(tpl.id)}
                    class="rounded px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                  >
                    삭제
                  </button>
                {/if}
              </div>
            </div>
          {/each}
        </div>
      {/if}
    </section>
  </main>

  <LegalFooter />
</div>

{#if actionDialog}
  <dialog
    use:modalDialog
    aria-labelledby="library-action-title"
    aria-describedby="library-action-description"
    oncancel={(event) => {
      event.preventDefault();
      closeAction();
    }}
    onclose={(event) => reconcileNativeClose(event, actionBusy, closeAction)}
    class="m-auto w-[28rem] max-w-[calc(100vw-2rem)] max-h-[85vh] overflow-y-auto rounded-2xl bg-white p-5 text-gray-800 shadow-2xl backdrop:bg-black/50"
  >
    <form
      onsubmit={(event) => {
        event.preventDefault();
        void submitAction();
      }}
    >
      <h2 id="library-action-title" class="text-lg font-semibold">
        {actionDialog.type === 'rename' ? $t('library.renameTitle') : $t('library.deleteTitle')}
      </h2>
      <p id="library-action-description" class="mt-2 break-words text-sm text-gray-500">
        {#if actionDialog.type === 'rename'}
          {$t('library.renameHelp', { name: actionDialog.name })}
        {:else if user}
          “{actionDialog.name}” 프로젝트를 계정에서 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.
        {:else}
          {$t('library.deleteHelp', { name: actionDialog.name })}
        {/if}
      </p>
      {#if actionDialog.type === 'rename'}
        <label for="library-project-name" class="mt-4 block text-sm font-medium">{$t('library.name')}</label>
        <input
          id="library-project-name"
          type="text"
          bind:value={renameValue}
          disabled={actionBusy}
          required
          class="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-blue-500"
        />
      {/if}
      {#if actionError}
        <p role="alert" class="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-900">
          {projectServiceMessage(actionError, $locale)}
        </p>
      {/if}
      <div class="mt-5 flex justify-end gap-3">
        <button
          type="button"
          onclick={closeAction}
          disabled={actionBusy}
          class="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold disabled:opacity-40"
        >
          {$t('library.cancel')}
        </button>
        <button
          type="submit"
          disabled={actionBusy || (actionDialog.type === 'rename' && !renameValue.trim())}
          class="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 {actionDialog.type ===
          'rename'
            ? 'bg-blue-600'
            : 'bg-red-600'}"
        >
          {actionDialog.type === 'rename' ? $t('library.saveName') : $t('library.deleteTitle')}
        </button>
      </div>
    </form>
  </dialog>
{/if}
