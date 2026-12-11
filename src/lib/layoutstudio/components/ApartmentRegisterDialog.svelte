<script lang="ts">
  import { onDestroy } from 'svelte';
  import { resolve } from '$app/paths';
  import type { Project } from '$lib/models/types';
  import { modalDialog, reconcileNativeClose } from '$lib/utils/modalDialog';
  import { computeProjectAreaSqm } from '$lib/layoutstudio/client/shareAndTemplate';
  import {
    registerApartmentFloorplanClient,
    searchApartmentsClient,
    type ApartmentSearchItem,
  } from '$lib/layoutstudio/client/apartments';

  interface Props {
    open?: boolean;
    project: Project | null;
    initialAptId?: string;
    initialAptName?: string;
    initialAreaLabel?: string;
    initialAreaSqm?: number | null;
    onClose: () => void;
  }

  let {
    open = false,
    project,
    initialAptId = '',
    initialAptName = '',
    initialAreaLabel = '',
    initialAreaSqm = null,
    onClose,
  }: Props = $props();

  let selectedApt = $state<{ id: string; complexName: string; region: string } | null>(null);
  let searchQuery = $state('');
  let searchResults = $state<ApartmentSearchItem[]>([]);
  let searching = $state(false);
  let searchError = $state<string | null>(null);
  let searchSeq = 0;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  let areaLabel = $state('');
  let areaSqmInput = $state('');
  let bayLabel = $state('');
  let busy = $state(false);
  let error = $state<string | null>(null);
  let done = $state(false);
  let wasOpen = false;

  onDestroy(() => {
    if (debounceTimer) clearTimeout(debounceTimer);
  });

  $effect(() => {
    if (open && !wasOpen) {
      wasOpen = true;
      error = null;
      done = false;
      busy = false;
      bayLabel = '';
      searchQuery = '';
      searchError = null;

      if (initialAptId.trim() && initialAptName.trim()) {
        selectedApt = {
          id: initialAptId.trim(),
          complexName: initialAptName.trim(),
          region: '',
        };
      } else {
        selectedApt = null;
        void runSearch('');
      }

      areaLabel = initialAreaLabel.trim();
      if (initialAreaSqm !== null && Number.isFinite(initialAreaSqm) && initialAreaSqm > 0) {
        areaSqmInput = String(initialAreaSqm);
      } else {
        const computed = computeProjectAreaSqm(project);
        areaSqmInput = computed !== null ? String(computed) : '';
      }
    } else if (!open && wasOpen) {
      wasOpen = false;
    }
  });

  async function runSearch(query: string) {
    const reqId = ++searchSeq;
    searching = true;
    searchError = null;
    try {
      const items = await searchApartmentsClient(query, 8);
      if (reqId !== searchSeq) return;
      searchResults = items;
    } catch (err) {
      if (reqId !== searchSeq) return;
      searchError = err instanceof Error ? err.message : '아파트 단지를 검색하지 못했습니다.';
    } finally {
      if (reqId === searchSeq) searching = false;
    }
  }

  function onSearchInput(value: string) {
    searchQuery = value;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      void runSearch(value);
    }, 180);
  }

  function chooseApartment(item: ApartmentSearchItem) {
    selectedApt = {
      id: item.id,
      complexName: item.complexName,
      region: [item.sido, item.sigungu, item.dong].filter(Boolean).join(' '),
    };
    error = null;
  }

  function switchApartment() {
    selectedApt = null;
    searchQuery = '';
    void runSearch('');
  }

  async function handleSubmit(event: Event) {
    event.preventDefault();
    if (!project || busy) return;

    if (!selectedApt) {
      error = '등록할 아파트 단지를 먼저 선택해 주세요.';
      return;
    }

    const trimmedLabel = areaLabel.trim();
    if (!trimmedLabel) {
      error = '평형 표기를 입력해 주세요. (예: 84㎡ A)';
      return;
    }

    const parsedSqm = Number(areaSqmInput.trim());
    if (!Number.isFinite(parsedSqm) || parsedSqm <= 0 || parsedSqm > 10000) {
      error = '전용면적(㎡)을 0보다 큰 올바른 숫자로 입력해 주세요.';
      return;
    }

    busy = true;
    error = null;
    try {
      await registerApartmentFloorplanClient(selectedApt.id, {
        areaLabel: trimmedLabel,
        areaSqm: parsedSqm,
        bayLabel: bayLabel.trim() || undefined,
        project: $state.snapshot(project),
      });
      done = true;
    } catch (err) {
      error = err instanceof Error ? err.message : '아파트 도면 등록에 실패했습니다.';
    } finally {
      busy = false;
    }
  }
</script>

{#if open}
  <dialog
    use:modalDialog
    aria-labelledby="ls-apt-reg-title"
    oncancel={(e) => {
      if (busy) e.preventDefault();
      else onClose();
    }}
    onclose={(e) => reconcileNativeClose(e, busy, onClose)}
    class="m-auto w-[32rem] max-w-[calc(100vw-2rem)] max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-5 text-slate-800 shadow-2xl backdrop:bg-black/50"
  >
    <div class="flex items-start justify-between gap-3">
      <div>
        <h2 id="ls-apt-reg-title" class="text-lg font-bold text-gray-900">
          아파트 단지 도면 등록
        </h2>
        <p class="mt-1 text-xs text-gray-500">
          현재 편집 중인 도면을 아파트 단지 대표 벡터 도면으로 공유 등록합니다.
        </p>
      </div>
      <button
        type="button"
        aria-label="닫기"
        disabled={busy}
        onclick={onClose}
        class="rounded px-2 py-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 disabled:opacity-40"
      >
        ✕
      </button>
    </div>

    <div class="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
      배경 도면 이미지는 자동 제거되고 벡터(벽·문·방) 구조만 등록됩니다
    </div>

    {#if done}
      <div class="mt-4 space-y-4">
        <p role="status" class="rounded-lg bg-green-50 p-3 text-sm font-medium text-green-700">
          “{selectedApt?.complexName} · {areaLabel.trim()}” 도면이 등록되었습니다!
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
            onclick={onClose}
            class="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            닫기
          </button>
        </div>
      </div>
    {:else}
      <form onsubmit={handleSubmit} class="mt-4 space-y-3.5">
        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-semibold text-gray-700">대상 아파트 단지</span>
            {#if selectedApt}
              <button
                type="button"
                disabled={busy}
                onclick={switchApartment}
                class="text-xs font-semibold text-blue-600 underline hover:text-blue-800"
              >
                단지 변경
              </button>
            {/if}
          </div>

          {#if selectedApt}
            <div class="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5">
              <p class="text-sm font-bold text-gray-900">{selectedApt.complexName}</p>
              {#if selectedApt.region}
                <p class="text-xs text-gray-600">{selectedApt.region}</p>
              {/if}
            </div>
          {:else}
            <input
              type="search"
              value={searchQuery}
              oninput={(e) => onSearchInput((e.target as HTMLInputElement).value)}
              aria-label="아파트 단지 검색"
              placeholder="단지명 검색 (예: 래미안 원베일리, 헬리오시티)"
              disabled={busy}
              class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-blue-500"
            />

            {#if searchError}
              <p class="text-xs text-red-600">{searchError}</p>
            {:else if searching}
              <p class="text-xs text-gray-500">단지 검색 중…</p>
            {:else if searchResults.length === 0}
              <p class="text-xs text-gray-500">검색된 아파트 단지가 없습니다.</p>
            {:else}
              <div class="max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-gray-200 bg-gray-50 p-2">
                {#each searchResults as item (item.id)}
                  <button
                    type="button"
                    disabled={busy}
                    onclick={() => chooseApartment(item)}
                    class="flex w-full items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-left text-xs border border-gray-200 hover:border-blue-400 hover:bg-blue-50"
                  >
                    <div class="min-w-0">
                      <p class="font-semibold text-gray-900 truncate">{item.complexName}</p>
                      <p class="text-[11px] text-gray-500 truncate">
                        {[item.sido, item.sigungu, item.dong].filter(Boolean).join(' ')}
                      </p>
                    </div>
                    <span class="shrink-0 text-[11px] font-medium text-blue-600">선택</span>
                  </button>
                {/each}
              </div>
            {/if}
          {/if}
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label for="ls-apt-reg-area-label" class="block text-xs font-semibold text-gray-700">
              평형 표기 (예: 84㎡ A)
            </label>
            <input
              id="ls-apt-reg-area-label"
              type="text"
              bind:value={areaLabel}
              maxlength={40}
              required
              disabled={busy}
              placeholder="예: 84㎡ A"
              class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-blue-500"
            />
          </div>

          <div>
            <label for="ls-apt-reg-area-sqm" class="block text-xs font-semibold text-gray-700">
              전용면적 (㎡)
            </label>
            <input
              id="ls-apt-reg-area-sqm"
              type="number"
              step="0.01"
              min="1"
              max="10000"
              bind:value={areaSqmInput}
              required
              disabled={busy}
              placeholder="예: 84.9"
              class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-blue-500"
            />
          </div>
        </div>

        <div>
          <label for="ls-apt-reg-bay-label" class="block text-xs font-semibold text-gray-700">
            구조 타입 (선택)
          </label>
          <input
            id="ls-apt-reg-bay-label"
            type="text"
            bind:value={bayLabel}
            maxlength={40}
            disabled={busy}
            placeholder="예: 4Bay 판상형, 타워형"
            class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-blue-500"
          />
        </div>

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
            class="rounded-lg border border-gray-300 px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40"
          >
            취소
          </button>
          <button
            type="submit"
            disabled={busy}
            class="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? '등록 중…' : '단지 도면 등록'}
          </button>
        </div>
      </form>
    {/if}
  </dialog>
{/if}
