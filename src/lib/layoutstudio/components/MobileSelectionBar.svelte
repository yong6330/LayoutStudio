<script lang="ts">
  import { locale } from '$lib/i18n';
  import { customModelName, furnitureName } from '$lib/i18n/furnitureNames';
  import { koreanFurniturePresets } from '$lib/layoutstudio/koreanFurniturePresets';
  import type { FurnitureItem } from '$lib/models/types';
  import {
    activeFloor,
    currentProject,
    duplicateFurniture,
    removeFurniture,
    rotateFurniture,
    selectedElementId,
    selectedElementIds,
    updateFurniture,
  } from '$lib/stores/project';
  import { viewOnly } from '$lib/stores/viewOnly';
  import { getCatalogItem, getFurnitureSize } from '$lib/utils/furnitureCatalog';

  let { mode, catalogOpen = false }: { mode: '2d' | '3d'; catalogOpen?: boolean } = $props();

  let sizeOpen = $state(false);
  let lastSelectedId: string | null = null;

  const selectedFurniture = $derived.by<FurnitureItem | null>(() => {
    if (mode !== '2d' || $viewOnly || catalogOpen || !$selectedElementId || !$activeFloor) return null;
    const item = $activeFloor.furniture.find((entry) => entry.id === $selectedElementId);
    if (!item) return null;
    // Clone top-level reference because store mutate() updates FurnitureItem fields in place.
    return { ...item, position: { ...item.position }, scale: { ...item.scale } };
  });

  $effect(() => {
    const id = $selectedElementId;
    if (id !== lastSelectedId) {
      lastSelectedId = id;
      sizeOpen = false;
    }
  });

  const size = $derived(selectedFurniture ? getFurnitureSize(selectedFurniture) : null);

  const displayName = $derived.by(() => {
    if (!selectedFurniture) return '';
    const custom = customModelName(selectedFurniture, $currentProject);
    if (custom) return custom;
    const preset = koreanFurniturePresets.find(
      (p) =>
        p.catalogId === selectedFurniture.catalogId &&
        p.width === selectedFurniture.width &&
        p.depth === selectedFurniture.depth
    );
    if (preset) return preset.nameKo;
    return getCatalogItem(selectedFurniture.catalogId)
      ? furnitureName(selectedFurniture.catalogId, $locale)
      : '가구';
  });

  const normalizedRotation = $derived(
    selectedFurniture ? Math.round((((selectedFurniture.rotation % 360) + 360) % 360)) : 0
  );

  function handleRotate90() {
    if (!selectedFurniture || selectedFurniture.locked) return;
    rotateFurniture(selectedFurniture.id, 90);
  }

  function handleDuplicate() {
    if (!selectedFurniture) return;
    const newId = duplicateFurniture(selectedFurniture.id);
    if (newId) {
      selectedElementIds.set(new Set());
      selectedElementId.set(newId);
    }
  }

  function handleDelete() {
    if (!selectedFurniture || selectedFurniture.locked) return;
    removeFurniture(selectedFurniture.id);
    selectedElementIds.set(new Set());
    selectedElementId.set(null);
  }

  function displayDimension(cm: number): number {
    return Math.round(cm * 1000) / 1000;
  }

  function updateDimension(axis: 'width' | 'depth' | 'height', event: Event) {
    if (!selectedFurniture || selectedFurniture.locked || !size) return;
    const input = event.currentTarget as HTMLInputElement;
    const parsed = input.valueAsNumber;
    if (!input.value.trim() || !input.validity.valid || !Number.isFinite(parsed) || parsed < 1) {
      if (event.type === 'blur') {
        input.value = String(displayDimension(size[axis]));
      }
      return;
    }
    if (parsed === displayDimension(size[axis])) {
      return;
    }
    const scaleAxis = axis === 'width' ? 'x' : axis === 'depth' ? 'y' : 'z';
    const scaleFactor = Math.abs(selectedFurniture.scale?.[scaleAxis] ?? 1) || 1;
    const nextStored = parsed / scaleFactor;
    if (nextStored === selectedFurniture[axis]) {
      return;
    }
    updateFurniture(selectedFurniture.id, { [axis]: nextStored });
  }
</script>

{#if selectedFurniture && size}
  <div
    data-testid="mobile-selection-bar"
    role="region"
    aria-label="선택된 가구 편집"
    class="md:hidden fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 w-[calc(100vw-1rem)] max-w-md z-40 rounded-2xl border border-gray-200 bg-white/95 backdrop-blur p-2.5 shadow-xl space-y-2"
  >
    <div class="flex items-center justify-between gap-2 px-1">
      <div class="flex items-center gap-2 min-w-0">
        <span class="text-xs font-bold text-slate-800 truncate">{displayName}</span>
        <span
          data-testid="mobile-selection-rotation"
          class="shrink-0 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 tabular-nums"
        >
          {normalizedRotation}°
        </span>
        {#if selectedFurniture.locked}
          <span class="shrink-0 text-[11px] text-amber-700">🔒</span>
        {/if}
      </div>
      <button
        type="button"
        aria-label="선택 해제"
        onclick={() => {
          selectedElementIds.set(new Set());
          selectedElementId.set(null);
        }}
        class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs text-gray-400 hover:bg-gray-100 hover:text-gray-600"
      >
        ✕
      </button>
    </div>

    <div class="grid grid-cols-4 gap-1.5">
      <button
        type="button"
        disabled={!!selectedFurniture.locked}
        onclick={handleRotate90}
        class="min-h-10 rounded-xl border border-gray-200 bg-gray-50 px-1.5 py-1.5 text-[11px] font-semibold text-slate-800 active:bg-gray-100 disabled:opacity-40 whitespace-nowrap"
      >
        ↻ 90° 회전
      </button>

      <button
        type="button"
        aria-expanded={sizeOpen}
        aria-label={`크기(W×D×H) ${Math.round(size.width)}×${Math.round(size.depth)}×${Math.round(size.height)}cm`}
        onclick={() => (sizeOpen = !sizeOpen)}
        class="min-h-10 flex flex-col items-center justify-center rounded-xl border px-1.5 py-1 text-[10px] leading-tight transition-colors {sizeOpen
          ? 'border-blue-400 bg-blue-50 text-blue-700'
          : 'border-gray-200 bg-white text-slate-700 active:bg-gray-50'}"
      >
        <span class="font-semibold">크기</span>
        <span class="tabular-nums text-[10px]">{Math.round(size.width)}×{Math.round(size.depth)}×{Math.round(size.height)}</span>
      </button>

      <button
        type="button"
        onclick={handleDuplicate}
        class="min-h-10 rounded-xl border border-gray-200 bg-white px-1.5 py-1.5 text-[11px] font-semibold text-slate-700 active:bg-gray-50 whitespace-nowrap"
      >
        복제
      </button>

      <button
        type="button"
        disabled={!!selectedFurniture.locked}
        onclick={handleDelete}
        class="min-h-10 rounded-xl border border-red-200 bg-red-50 px-1.5 py-1.5 text-[11px] font-semibold text-red-600 active:bg-red-100 disabled:opacity-40 whitespace-nowrap"
      >
        삭제
      </button>
    </div>

    {#if sizeOpen}
      <div class="grid grid-cols-3 gap-2 border-t border-gray-100 pt-2">
        <label class="block">
          <span class="block text-[10px] font-medium text-gray-500">가로 W (cm)</span>
          <input
            type="number"
            min="1"
            step="any"
            disabled={!!selectedFurniture.locked}
            value={displayDimension(size.width)}
            oninput={(e) => updateDimension('width', e)}
            onblur={(e) => updateDimension('width', e)}
            class="mt-0.5 w-full rounded-lg border border-gray-200 px-2 py-1 text-xs text-slate-800"
          />
        </label>
        <label class="block">
          <span class="block text-[10px] font-medium text-gray-500">세로 D (cm)</span>
          <input
            type="number"
            min="1"
            step="any"
            disabled={!!selectedFurniture.locked}
            value={displayDimension(size.depth)}
            oninput={(e) => updateDimension('depth', e)}
            onblur={(e) => updateDimension('depth', e)}
            class="mt-0.5 w-full rounded-lg border border-gray-200 px-2 py-1 text-xs text-slate-800"
          />
        </label>
        <label class="block">
          <span class="block text-[10px] font-medium text-gray-500">높이 H (cm)</span>
          <input
            type="number"
            min="1"
            step="any"
            disabled={!!selectedFurniture.locked}
            value={displayDimension(size.height)}
            oninput={(e) => updateDimension('height', e)}
            onblur={(e) => updateDimension('height', e)}
            class="mt-0.5 w-full rounded-lg border border-gray-200 px-2 py-1 text-xs text-slate-800"
          />
        </label>
      </div>
    {/if}
  </div>
{/if}
