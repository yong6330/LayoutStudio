<script lang="ts">
  import { onDestroy } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { openProject } from '$lib/services/projectOpening';
  import { readProject } from '$lib/utils/projectValidation';
  import { koreanApartmentTemplates } from '$lib/layoutstudio/koreanTemplates';
  import {
    createApartmentClient,
    fetchApartmentFloorplansClient,
    searchApartmentsClient,
    vectorizeAndCreateProject,
    type ApartmentFloorplanRecord,
    type ApartmentSearchItem,
    type ApartmentWithFloorplans,
    type RecommendedAreaEntry,
  } from '$lib/layoutstudio/client/apartments';

  interface Props {
    enabled?: boolean;
    disabled?: boolean;
    openingSignal?: AbortSignal;
  }

  let { enabled = true, disabled = false, openingSignal }: Props = $props();

  let query = $state('');
  let apartments = $state<ApartmentSearchItem[]>([]);
  let searching = $state(false);
  let searchError = $state<string | null>(null);
  let initialLoaded = false;
  let searchSeq = 0;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  let selectedId = $state<string | null>(null);
  let selectedDetail = $state.raw<ApartmentWithFloorplans | null>(null);
  let detailLoading = $state(false);
  let detailError = $state<string | null>(null);
  let detailSeq = 0;

  let selectedAreaLabel = $state('');
  let actionBusy = $state<string | null>(null);
  let actionError = $state<string | null>(null);

  let addFormOpen = $state(false);
  let newComplexName = $state('');
  let newSido = $state('');
  let newSigungu = $state('');
  let newAreaInput = $state('59, 84');
  let createBusy = $state(false);
  let createError = $state<string | null>(null);

  let vectorizeInput: HTMLInputElement | undefined = $state();

  const isBusy = $derived(disabled || Boolean(actionBusy));

  const selectedAreaEntry = $derived.by<RecommendedAreaEntry | null>(() => {
    const areas = selectedDetail?.recommendedAreas ?? [];
    if (areas.length === 0) return null;
    return areas.find((a) => a.areaLabel === selectedAreaLabel) ?? areas[0];
  });

  onDestroy(() => {
    if (debounceTimer) clearTimeout(debounceTimer);
  });

  $effect(() => {
    if (enabled && !initialLoaded) {
      initialLoaded = true;
      void runSearch('');
    }
  });

  function newUuid(): string {
    return (
      globalThis.crypto?.randomUUID?.() ??
      `apt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    );
  }

  function editorHref(params: {
    projectId: string;
    aptId: string;
    aptName: string;
    areaLabel: string;
    areaSqm: number;
  }): string {
    const qs = new URLSearchParams({
      id: params.projectId,
      aptId: params.aptId,
      aptName: params.aptName,
      areaLabel: params.areaLabel,
      areaSqm: String(params.areaSqm),
    });
    return `${resolve('/editor')}?${qs.toString()}`;
  }

  function formatRegion(apt: ApartmentSearchItem): string {
    return [apt.sido, apt.sigungu, apt.dong].filter(Boolean).join(' ');
  }

  function parseAreaInputs(raw: string): string[] {
    const tokens = raw
      .split(/[,/\n]+/)
      .map((item) => item.trim())
      .filter(Boolean);
    const out: string[] = [];
    for (const token of tokens) {
      const normalized = /^\d+(?:\.\d+)?$/.test(token) ? `${token}㎡` : token;
      if (normalized.length <= 24 && !out.includes(normalized)) {
        out.push(normalized);
      }
    }
    return out.length > 0 ? out.slice(0, 20) : ['59㎡', '84㎡'];
  }

  async function runSearch(nextQuery: string) {
    const reqId = ++searchSeq;
    searching = true;
    searchError = null;
    try {
      const results = await searchApartmentsClient(nextQuery, 12);
      if (reqId !== searchSeq) return;
      apartments = results;
    } catch (err) {
      if (reqId !== searchSeq) return;
      searchError = err instanceof Error ? err.message : '아파트 단지를 검색하지 못했습니다.';
    } finally {
      if (reqId === searchSeq) searching = false;
    }
  }

  function onQueryInput(value: string) {
    query = value;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      void runSearch(value);
    }, 180);
  }

  async function selectApartment(apartmentId: string) {
    const reqId = ++detailSeq;
    selectedId = apartmentId;
    detailLoading = true;
    detailError = null;
    actionError = null;

    try {
      const detail = await fetchApartmentFloorplansClient(apartmentId);
      if (reqId !== detailSeq) return;
      selectedDetail = detail;
      const preferred =
        detail.recommendedAreas.find((a) => a.areaLabel.includes('84')) ??
        detail.recommendedAreas[0];
      selectedAreaLabel = preferred?.areaLabel ?? '';
    } catch (err) {
      if (reqId !== detailSeq) return;
      detailError = err instanceof Error ? err.message : '단지 도면 정보를 불러오지 못했습니다.';
    } finally {
      if (reqId === detailSeq) detailLoading = false;
    }
  }

  async function openRegisteredFloorplan(fp: ApartmentFloorplanRecord) {
    if (!selectedDetail || isBusy) return;
    const apt = selectedDetail.apartment;
    actionError = null;
    actionBusy = '등록된 단지 도면을 여는 중…';
    try {
      const prepared = readProject($state.snapshot(fp.project));
      prepared.id = newUuid();
      prepared.name = `${apt.complexName} ${fp.areaLabel}`.trim();
      prepared.createdAt = new Date();
      prepared.updatedAt = new Date();
      const opened = await openProject(() => prepared, 'new', openingSignal);
      if (!opened) return;
      await goto(
        editorHref({
          projectId: opened.id,
          aptId: apt.id,
          aptName: apt.complexName,
          areaLabel: fp.areaLabel,
          areaSqm: fp.areaSqm,
        })
      );
    } catch (err) {
      actionError = err instanceof Error ? err.message : '등록된 도면을 열지 못했습니다.';
    } finally {
      actionBusy = null;
    }
  }

  async function openRecommendedTemplate(rec: RecommendedAreaEntry) {
    if (!selectedDetail || isBusy) return;
    const apt = selectedDetail.apartment;
    const tpl =
      koreanApartmentTemplates.find((item) => item.id === rec.templateId) ??
      koreanApartmentTemplates[0];
    actionError = null;
    actionBusy = `${rec.areaLabel} 추천 도면을 여는 중…`;
    try {
      const prepared = readProject(tpl.create());
      prepared.id = newUuid();
      prepared.name = `${apt.complexName} ${rec.areaLabel}`.trim();
      prepared.createdAt = new Date();
      prepared.updatedAt = new Date();
      const opened = await openProject(() => prepared, 'new', openingSignal);
      if (!opened) return;
      await goto(
        editorHref({
          projectId: opened.id,
          aptId: apt.id,
          aptName: apt.complexName,
          areaLabel: rec.areaLabel,
          areaSqm: rec.areaSqm,
        })
      );
    } catch (err) {
      actionError = err instanceof Error ? err.message : '추천 도면을 열지 못했습니다.';
    } finally {
      actionBusy = null;
    }
  }

  async function onVectorizeFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !selectedDetail || isBusy) return;

    const apt = selectedDetail.apartment;
    const areaEntry = selectedAreaEntry;
    const areaLabel = areaEntry?.areaLabel ?? '84㎡';
    const areaSqm = areaEntry?.areaSqm ?? 84;

    actionError = null;
    actionBusy = '도면에서 벽·방 구조를 추출하는 중...';
    try {
      const result = await vectorizeAndCreateProject({
        file,
        name: `${apt.complexName} ${areaLabel}`.trim(),
        areaSqm,
      });
      await goto(
        editorHref({
          projectId: result.projectId,
          aptId: apt.id,
          aptName: apt.complexName,
          areaLabel,
          areaSqm,
        })
      );
    } catch (err) {
      actionError =
        err instanceof Error ? err.message : '도면 이미지를 AI 벡터 도면으로 변환하지 못했습니다.';
    } finally {
      actionBusy = null;
    }
  }

  async function submitCreateApartment(event: Event) {
    event.preventDefault();
    if (createBusy || isBusy) return;

    const complexName = newComplexName.trim();
    const sido = newSido.trim();
    const sigungu = newSigungu.trim();
    if (complexName.length < 2) {
      createError = '단지명을 2자 이상 입력해 주세요.';
      return;
    }
    if (!sido || !sigungu) {
      createError = '시/도와 시/군/구를 모두 입력해 주세요.';
      return;
    }

    createBusy = true;
    createError = null;
    try {
      const created = await createApartmentClient({
        complexName,
        sido,
        sigungu,
        areaTypes: parseAreaInputs(newAreaInput),
      });
      newComplexName = '';
      newSido = '';
      newSigungu = '';
      addFormOpen = false;
      query = created.complexName;
      apartments = [created, ...apartments.filter((a) => a.id !== created.id)];
      await selectApartment(created.id);
    } catch (err) {
      createError = err instanceof Error ? err.message : '아파트 단지를 등록하지 못했습니다.';
    } finally {
      createBusy = false;
    }
  }
</script>

<input
  bind:this={vectorizeInput}
  type="file"
  accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
  class="hidden"
  onchange={onVectorizeFileSelected}
/>

<section
  aria-labelledby="ls-apt-search-heading"
  class="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm"
>
  <div class="flex flex-wrap items-start justify-between gap-3">
    <div class="min-w-0">
      <div class="flex flex-wrap items-center gap-2">
        <h2 id="ls-apt-search-heading" class="text-lg font-bold text-gray-900">
          우리 집 아파트 이름으로 도면 찾기
        </h2>
        <span class="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
          단지 검색 · AI 변환
        </span>
      </div>
      <p class="mt-0.5 text-xs text-gray-500">
        단지명·지역·평형으로 아파트 도면을 찾거나, 가지고 계신 평면도 사진으로 2D/3D 벡터 구조를 자동 추출하세요.
      </p>
    </div>

    <button
      type="button"
      aria-expanded={addFormOpen}
      onclick={() => {
        addFormOpen = !addFormOpen;
        createError = null;
      }}
      class="shrink-0 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-50"
    >
      우리 아파트가 목록에 없나요?
    </button>
  </div>

  <!-- Search bar -->
  <div class="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
    <div class="relative flex-1 min-w-0">
      <input
        id="ls-apt-search-input"
        type="search"
        value={query}
        oninput={(e) => onQueryInput((e.target as HTMLInputElement).value)}
        aria-label="우리 집 아파트 이름으로 도면 찾기"
        placeholder="예: 래미안 원베일리, 헬리오시티, 원주 더샵..."
        class="w-full rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm text-gray-900 outline-blue-500"
      />
    </div>
    {#if query.trim()}
      <button
        type="button"
        onclick={() => {
          query = '';
          void runSearch('');
        }}
        class="self-start sm:self-auto rounded-xl border border-gray-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
      >
        검색 초기화
      </button>
    {/if}
  </div>

  {#if addFormOpen}
    <form
      onsubmit={submitCreateApartment}
      class="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4 space-y-3"
    >
      <div class="flex items-center justify-between gap-2">
        <h3 class="text-sm font-bold text-gray-900">새 아파트 단지 직접 추가</h3>
        <button
          type="button"
          onclick={() => (addFormOpen = false)}
          class="text-xs font-semibold text-gray-500 hover:text-gray-800"
        >
          닫기
        </button>
      </div>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label for="ls-new-apt-name" class="block text-xs font-semibold text-gray-700">단지명</label>
          <input
            id="ls-new-apt-name"
            type="text"
            required
            maxlength={80}
            bind:value={newComplexName}
            disabled={createBusy}
            placeholder="예: 원주 푸르지오 1단지"
            class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-blue-500"
          />
        </div>
        <div>
          <label for="ls-new-apt-sido" class="block text-xs font-semibold text-gray-700">시/도</label>
          <input
            id="ls-new-apt-sido"
            type="text"
            required
            maxlength={30}
            bind:value={newSido}
            disabled={createBusy}
            placeholder="예: 강원특별자치도"
            class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-blue-500"
          />
        </div>
        <div>
          <label for="ls-new-apt-sigungu" class="block text-xs font-semibold text-gray-700">시/군/구</label>
          <input
            id="ls-new-apt-sigungu"
            type="text"
            required
            maxlength={40}
            bind:value={newSigungu}
            disabled={createBusy}
            placeholder="예: 원주시"
            class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-blue-500"
          />
        </div>
        <div>
          <label for="ls-new-apt-areas" class="block text-xs font-semibold text-gray-700">
            대표 평형(예: 59, 84)
          </label>
          <input
            id="ls-new-apt-areas"
            type="text"
            maxlength={80}
            bind:value={newAreaInput}
            disabled={createBusy}
            placeholder="예: 59, 84, 102"
            class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-blue-500"
          />
        </div>
      </div>

      {#if createError}
        <p role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          {createError}
        </p>
      {/if}

      <div class="flex justify-end gap-2">
        <button
          type="submit"
          disabled={createBusy}
          class="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {createBusy ? '등록 중…' : '단지 등록하고 선택'}
        </button>
      </div>
    </form>
  {/if}

  {#if searchError}
    <p role="alert" class="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
      {searchError}
    </p>
  {/if}

  <!-- Autocomplete / Suggestions List -->
  <div class="mt-4 space-y-2">
    <div class="flex items-center justify-between text-xs text-gray-500">
      <span>
        {#if query.trim()}
          검색 결과 ({apartments.length}건)
        {:else}
          인기 아파트 단지 추천
        {/if}
      </span>
      {#if searching}
        <span role="status">검색 중…</span>
      {/if}
    </div>

    {#if apartments.length === 0 && !searching}
      <div class="rounded-xl border border-dashed border-gray-300 bg-gray-50 px-4 py-5 text-center text-xs text-gray-500">
        <p>일치하는 아파트 단지를 찾지 못했습니다.</p>
        <button
          type="button"
          onclick={() => {
            addFormOpen = true;
            newComplexName = query.trim();
          }}
          class="mt-2 font-semibold text-blue-600 underline"
        >
          “{query.trim() || '새 단지'}” 직접 추가하기
        </button>
      </div>
    {:else}
      <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {#each apartments as apt (apt.id)}
          {@const isSelected = selectedId === apt.id}
          <button
            type="button"
            onclick={() => void selectApartment(apt.id)}
            class="flex flex-col justify-between rounded-xl border p-3 text-left transition-all min-w-0 {isSelected
              ? 'border-blue-400 bg-blue-50 ring-1 ring-blue-200'
              : 'border-gray-200 bg-white hover:border-blue-300 hover:bg-gray-50'}"
          >
            <div class="min-w-0 w-full">
              <div class="flex items-start justify-between gap-2">
                <span class="font-bold text-sm text-gray-900 break-words">{apt.complexName}</span>
                {#if apt.floorplanCount > 0}
                  <span class="shrink-0 rounded-full bg-green-50 px-2 py-0.5 text-[11px] font-semibold text-green-700">
                    등록 도면 {apt.floorplanCount}건
                  </span>
                {/if}
              </div>
              <p class="mt-1 text-xs text-gray-600 break-words">{formatRegion(apt)}</p>
              {#if apt.roadAddress}
                <p class="mt-0.5 truncate text-[11px] text-gray-400">{apt.roadAddress}</p>
              {/if}
            </div>

            <div class="mt-2.5 flex flex-wrap gap-1">
              {#each apt.areaTypes.slice(0, 6) as area (area)}
                <span class="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-medium text-gray-700">
                  {area}
                </span>
              {/each}
              {#if apt.areaTypes.length > 6}
                <span class="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-500">
                  +{apt.areaTypes.length - 6}
                </span>
              {/if}
            </div>
          </button>
        {/each}
      </div>
    {/if}
  </div>

  <!-- Selected Apartment Detail Panel -->
  {#if selectedId}
    <div
      data-testid="apt-detail-panel"
      class="mt-5 rounded-2xl border border-blue-200 bg-gray-50 p-4 sm:p-5 space-y-5"
    >
      {#if detailLoading}
        <p role="status" class="text-xs font-medium text-gray-500">단지 도면 정보를 불러오는 중…</p>
      {:else if detailError}
        <p role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{detailError}</p>
      {:else if selectedDetail}
        {@const apt = selectedDetail.apartment}
        <div class="flex flex-wrap items-start justify-between gap-3 border-b border-gray-200 pb-3">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <h3 class="text-base font-bold text-gray-900 break-words">{apt.complexName}</h3>
              {#if apt.households}
                <span class="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-gray-600 border border-gray-200">
                  {apt.households.toLocaleString()}세대
                </span>
              {/if}
              {#if apt.builtYear}
                <span class="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-gray-600 border border-gray-200">
                  {apt.builtYear}년
                </span>
              {/if}
            </div>
            <p class="mt-1 text-xs text-gray-600 break-words">
              {formatRegion(apt)}{apt.roadAddress ? ` · ${apt.roadAddress}` : ''}
            </p>
          </div>
          <button
            type="button"
            onclick={() => {
              selectedId = null;
              selectedDetail = null;
            }}
            class="rounded-lg border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100"
          >
            선택 닫기
          </button>
        </div>

        {#if actionBusy}
          <p role="status" class="rounded-lg bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700">
            {actionBusy}
          </p>
        {/if}
        {#if actionError}
          <p role="alert" class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
            {actionError}
          </p>
        {/if}

        <!-- Registered vector floorplans for this complex -->
        <div class="space-y-2.5">
          <h4 class="text-sm font-bold text-gray-900">
            등록된 단지 도면 ({selectedDetail.floorplans.length})
          </h4>
          {#if selectedDetail.floorplans.length === 0}
            <p class="rounded-xl border border-dashed border-gray-300 bg-white px-3 py-4 text-xs text-gray-500">
              아직 등록된 단지 전용 도면이 없습니다. 아래 표준 추천 도면으로 시작하거나 도면 사진을 AI로 자동 변환한 뒤 편집기에서 등록해 보세요.
            </p>
          {:else}
            <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {#each selectedDetail.floorplans as fp (fp.id)}
                <div class="flex flex-col justify-between rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm min-w-0">
                  <div>
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-sm font-bold text-gray-900 break-words">{fp.areaLabel}</span>
                      <span class="shrink-0 rounded bg-green-50 px-2 py-0.5 text-[11px] font-semibold text-green-700">
                        {fp.areaSqm}㎡
                      </span>
                    </div>
                    <p class="mt-1 text-[11px] text-gray-500">
                      {fp.bayLabel ? `${fp.bayLabel} · ` : ''}작성자: {fp.ownerName}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onclick={() => void openRegisteredFloorplan(fp)}
                    class="mt-3 w-full rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
                  >
                    이 도면으로 시작
                  </button>
                </div>
              {/each}
            </div>
          {/if}
        </div>

        <!-- Recommended standard templates by area -->
        <div class="space-y-2.5">
          <div>
            <h4 class="text-sm font-bold text-gray-900">평형별 추천 도면</h4>
            <p class="text-[11px] text-gray-500">
              평형을 누르면 가장 가까운 한국 아파트 표준 평면도로 바로 편집을 시작합니다.
            </p>
          </div>
          <div class="flex flex-wrap gap-2">
            {#each selectedDetail.recommendedAreas as rec (rec.areaLabel)}
              <button
                type="button"
                disabled={isBusy}
                onclick={() => void openRecommendedTemplate(rec)}
                class="inline-flex items-center gap-2 rounded-xl border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold text-gray-800 transition-colors hover:border-blue-400 hover:bg-blue-50 disabled:opacity-50"
              >
                <span class="text-blue-700">{rec.areaLabel}</span>
                <span class="text-gray-500 font-normal">· {rec.templateBayLabel}</span>
              </button>
            {/each}
          </div>
        </div>

        <!-- AI Auto Vectorize with selected area scale -->
        <div class="rounded-xl border border-blue-200 bg-white p-4">
          <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div class="min-w-0">
              <h4 class="text-sm font-bold text-gray-900">내 도면 이미지가 있으신가요?</h4>
              <p class="mt-0.5 text-xs text-gray-500">
                선택한 평형 면적 기준으로 축척을 자동 보정해 2D/3D 벽·방 구조를 추출합니다.
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              {#if selectedDetail.recommendedAreas.length > 0}
                <select
                  aria-label="AI 변환 기준 평형"
                  bind:value={selectedAreaLabel}
                  disabled={isBusy}
                  class="rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-xs font-semibold text-gray-800"
                >
                  {#each selectedDetail.recommendedAreas as rec (rec.areaLabel)}
                    <option value={rec.areaLabel}>{rec.areaLabel} ({rec.areaSqm}㎡)</option>
                  {/each}
                </select>
              {/if}
              <button
                type="button"
                disabled={isBusy}
                onclick={() => vectorizeInput?.click()}
                class="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-slate-700 disabled:opacity-50"
              >
                <span>✨</span>
                <span>도면 사진 → AI 자동 2D/3D 변환</span>
              </button>
            </div>
          </div>
        </div>
      {/if}
    </div>
  {/if}
</section>
