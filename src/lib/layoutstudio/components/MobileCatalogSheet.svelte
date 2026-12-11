<script lang="ts">
  import { locale, t, translate, type TranslationKey } from '$lib/i18n';
  import { catalogCategoryLabels } from '$lib/i18n/catalogCategories';
  import { furnitureName } from '$lib/i18n/furnitureNames';
  import { placeFurnitureAtViewCenter } from '$lib/layoutstudio/client/furniturePlacement';
  import { koreanFurniturePresets, type KoreanFurniturePreset } from '$lib/layoutstudio/koreanFurniturePresets';
  import FurnitureThumbnail from '$lib/components/sidebar/FurnitureThumbnail.svelte';
  import { furnitureCatalog, type FurnitureDef } from '$lib/utils/furnitureCatalog';
  import { modalDialog, reconcileNativeClose } from '$lib/utils/modalDialog';
  import { searchObjects } from '$lib/utils/objectSearch';
  import { headingsOfFurniture } from '$lib/utils/objectTaxonomy';

  let { open, onClose }: { open: boolean; onClose: () => void } = $props();

  let activeTab = $state<'korean' | 'all'>('korean');
  let searchQuery = $state('');
  let selectedCategory = $state<string | null>(null);

  const koreanCategories = $derived([...new Set(koreanFurniturePresets.map((p) => p.categoryKo))]);
  const nonSymbolCatalog = $derived(furnitureCatalog.filter((item) => !item.symbol));

  const trimmedQuery = $derived(searchQuery.trim());

  const filteredKorean = $derived.by(() => {
    const q = trimmedQuery.toLowerCase();
    return koreanFurniturePresets.filter((preset) => {
      if (selectedCategory && preset.categoryKo !== selectedCategory) return false;
      if (!q) return true;
      const localizedName = furnitureName(preset.catalogId, $locale).toLowerCase();
      return (
        preset.nameKo.toLowerCase().includes(q) ||
        preset.categoryKo.toLowerCase().includes(q) ||
        (preset.noteKo?.toLowerCase().includes(q) ?? false) ||
        localizedName.includes(q) ||
        preset.catalogId.toLowerCase().includes(q)
      );
    });
  });

  const filteredCatalog = $derived.by(() => {
    if (!trimmedQuery) return nonSymbolCatalog;
    return searchObjects(trimmedQuery, nonSymbolCatalog, (item) => ({
      names: [furnitureName(item.id, $locale), item.name],
      labels: [
        ...headingsOfFurniture(item.id).flatMap((entry) => [
          $t(entry.label),
          translate('en', entry.label),
        ]),
        item.category,
        ...(catalogCategoryLabels[item.category]
          ? [$t(catalogCategoryLabels[item.category] as TranslationKey)]
          : []),
      ],
    }));
  });

  function selectKoreanPreset(preset: KoreanFurniturePreset) {
    placeFurnitureAtViewCenter({
      catalogId: preset.catalogId,
      width: preset.width,
      depth: preset.depth,
      height: preset.height,
      color: preset.color,
    });
    searchQuery = '';
    onClose();
  }

  function selectCatalogItem(item: FurnitureDef) {
    placeFurnitureAtViewCenter({ catalogId: item.id });
    searchQuery = '';
    onClose();
  }

  function handleDialogKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  }

  $effect(() => {
    if (!open || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 768px)');
    if (mq.matches) {
      onClose();
      return;
    }
    const handleChange = (event: MediaQueryListEvent) => {
      if (event.matches) onClose();
    };
    mq.addEventListener('change', handleChange);
    return () => {
      mq.removeEventListener('change', handleChange);
    };
  });
</script>

{#if open}
  <dialog
    use:modalDialog
    aria-label="가구 추가 카탈로그"
    onclick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
    oncancel={(e) => {
      e.preventDefault();
      onClose();
    }}
    onclose={(e) => reconcileNativeClose(e, false, onClose)}
    onkeydown={handleDialogKeydown}
    class="modal-overlay md:hidden fixed inset-0 z-50 bg-black/45 flex flex-col justify-end"
  >
    <div
      data-testid="mobile-catalog-sheet"
      class="flex max-h-[78vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl pb-[env(safe-area-inset-bottom)]"
    >
      <div class="flex justify-center pt-2 pb-1">
        <span class="h-1 w-10 rounded-full bg-gray-300" aria-hidden="true"></span>
      </div>

      <div class="flex items-center justify-between gap-2 border-b border-gray-100 px-4 pb-2.5">
        <h2 class="text-sm font-bold text-slate-800">가구 추가</h2>
        <button
          type="button"
          aria-label="닫기"
          onclick={onClose}
          class="flex h-8 w-8 items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-600"
        >
          ✕
        </button>
      </div>

      <div class="space-y-2.5 border-b border-gray-100 px-4 py-2.5">
        <div class="relative">
          <input
            type="search"
            bind:value={searchQuery}
            aria-label="가구 검색"
            placeholder="가구 검색 (예: 퀸 침대, 소파, 냉장고)"
            class="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 pr-8 text-sm text-slate-800 outline-none focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100"
          />
          {#if searchQuery}
            <button
              type="button"
              aria-label="검색어 지우기"
              onclick={() => (searchQuery = '')}
              class="absolute right-2 top-1/2 -translate-y-1/2 rounded-full px-1.5 py-0.5 text-xs text-gray-400 hover:bg-gray-200 hover:text-gray-600"
            >
              ✕
            </button>
          {/if}
        </div>

        <div role="tablist" aria-label="가구 목록 분류" class="grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'korean'}
            onclick={() => (activeTab = 'korean')}
            class="rounded-lg py-1.5 text-xs font-semibold transition-colors {activeTab === 'korean'
              ? 'bg-white text-slate-800 shadow-sm'
              : 'text-gray-600 hover:text-gray-800'}"
          >
            한국 주거 추천
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'all'}
            onclick={() => (activeTab = 'all')}
            class="rounded-lg py-1.5 text-xs font-semibold transition-colors {activeTab === 'all'
              ? 'bg-white text-slate-800 shadow-sm'
              : 'text-gray-600 hover:text-gray-800'}"
          >
            전체 가구
          </button>
        </div>

        {#if activeTab === 'korean'}
          <div class="flex gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onclick={() => (selectedCategory = null)}
              class="shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium {selectedCategory === null
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-gray-200 bg-white text-gray-600'}"
            >
              전체
            </button>
            {#each koreanCategories as cat (cat)}
              <button
                type="button"
                onclick={() => (selectedCategory = selectedCategory === cat ? null : cat)}
                class="shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium {selectedCategory === cat
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-gray-200 bg-white text-gray-600'}"
              >
                {cat}
              </button>
            {/each}
          </div>
        {/if}
      </div>

      <div class="flex-1 overflow-y-auto p-3">
        {#if activeTab === 'korean'}
          {#if filteredKorean.length === 0}
            <p class="py-8 text-center text-xs text-gray-500">검색 조건에 맞는 추천 가구가 없습니다.</p>
          {:else}
            <div class="grid grid-cols-2 gap-2">
              {#each filteredKorean as preset (preset.id)}
                <button
                  type="button"
                  onclick={() => selectKoreanPreset(preset)}
                  class="flex flex-col items-start gap-1 rounded-xl border border-gray-200 bg-white p-2.5 text-left active:border-blue-400 active:bg-blue-50 transition-colors"
                >
                  <div class="flex w-full items-center justify-between gap-2">
                    <div class="h-10 w-10 shrink-0">
                      <FurnitureThumbnail catalogId={preset.catalogId} name={preset.nameKo} color={preset.color} />
                    </div>
                    <span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                      {preset.categoryKo}
                    </span>
                  </div>
                  <span class="text-xs font-semibold text-slate-800">{preset.nameKo}</span>
                  <span class="text-[11px] text-gray-500 tabular-nums">
                    {preset.width}×{preset.depth}×{preset.height}cm
                  </span>
                  {#if preset.noteKo}
                    <span class="text-[10px] text-gray-400 truncate w-full">{preset.noteKo}</span>
                  {/if}
                </button>
              {/each}
            </div>
          {/if}
        {:else if filteredCatalog.length === 0}
          <p class="py-8 text-center text-xs text-gray-500">검색 조건에 맞는 가구가 없습니다.</p>
        {:else}
          <div class="grid grid-cols-2 gap-2">
            {#each filteredCatalog as item (item.id)}
              {@const label = furnitureName(item.id, $locale)}
              <button
                type="button"
                onclick={() => selectCatalogItem(item)}
                class="flex flex-col items-start gap-1 rounded-xl border border-gray-200 bg-white p-2.5 text-left active:border-blue-400 active:bg-blue-50 transition-colors"
              >
                <div class="h-10 w-10">
                  <FurnitureThumbnail catalogId={item.id} name={label} color={item.color} />
                </div>
                <span class="text-xs font-semibold text-slate-800 break-words">{label}</span>
                <span class="text-[11px] text-gray-500 tabular-nums">
                  {item.width}×{item.depth}×{item.height}cm
                </span>
              </button>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  </dialog>
{/if}
