<script lang="ts">
  import { t } from '$lib/i18n';
  import { undo, undoHistoryStore, viewMode } from '$lib/stores/project';
  import { manualSave, saveError, saveState } from '$lib/stores/saveStatus';
  import { setEditorMode, viewOnly } from '$lib/stores/viewOnly';

  let {
    mode,
    buildPanelOpen = false,
    onOpenCatalog,
    onToggleTools,
  }: {
    mode: '2d' | '3d';
    buildPanelOpen?: boolean;
    onOpenCatalog: () => void;
    onToggleTools?: () => void;
  } = $props();

  const canUndo = $derived(!$viewOnly && $undoHistoryStore.entries.length > 0);

  const saveMeta = $derived.by(() => {
    if ($saveError) return { label: '저장 오류', dot: 'bg-red-500', text: 'text-red-700 bg-red-50 border-red-200' };
    if ($saveState === 'saving') return { label: '저장 중…', dot: 'bg-blue-500 animate-pulse', text: 'text-blue-700 bg-blue-50 border-blue-200' };
    if ($saveState === 'unsaved') return { label: '미저장', dot: 'bg-amber-500', text: 'text-amber-800 bg-amber-50 border-amber-200' };
    return { label: '저장됨', dot: 'bg-emerald-500', text: 'text-emerald-700 bg-emerald-50 border-emerald-200' };
  });

  function handleAddFurniture() {
    if ($viewOnly) {
      setEditorMode('edit');
    }
    if (mode === '3d') {
      viewMode.set('2d');
    }
    onOpenCatalog();
  }

  function handleToggleMode() {
    viewMode.set(mode === '2d' ? '3d' : '2d');
  }
</script>

<nav
  data-testid="mobile-action-bar"
  aria-label="모바일 빠른 도구"
  class="md:hidden shrink-0 min-h-14 border-t border-gray-200 bg-white/95 backdrop-blur px-2 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] z-30 shadow-[0_-2px_10px_rgba(15,23,42,0.06)] flex items-center"
>
  <div class="flex w-full items-center gap-1">
    {#if mode === '2d' && !$viewOnly && onToggleTools}
      <button
        type="button"
        data-testid="mobile-tools-toggle"
        onclick={onToggleTools}
        title={$t('buildTools.tools')}
        aria-label={$t('editorPanels.tools')}
        aria-expanded={buildPanelOpen}
        class="h-10 w-10 shrink-0 flex items-center justify-center rounded-xl border transition-colors {buildPanelOpen
          ? 'border-blue-500 bg-blue-50 text-blue-700'
          : 'border-gray-200 bg-white text-slate-700 active:bg-gray-50'}"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
        </svg>
      </button>
    {/if}

    <button
      type="button"
      data-testid="mobile-add-furniture"
      onclick={handleAddFurniture}
      class="flex-1 min-w-0 h-10 flex items-center justify-center gap-1 rounded-xl bg-blue-600 px-2 text-xs font-semibold text-white shadow-sm active:bg-blue-700 transition-colors whitespace-nowrap"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true">
        <line x1="12" y1="5" x2="12" y2="19" />
        <line x1="5" y1="12" x2="19" y2="12" />
      </svg>
      <span class="truncate">가구 추가</span>
    </button>

    <button
      type="button"
      data-testid="mobile-view-toggle"
      aria-label={mode === '2d' ? '3D 전환' : '2D 전환'}
      onclick={handleToggleMode}
      class="h-10 shrink-0 flex items-center justify-center gap-1 rounded-xl border border-gray-200 bg-gray-50 px-2.5 text-xs font-semibold text-slate-800 active:bg-gray-100 transition-colors whitespace-nowrap"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        {#if mode === '2d'}
          <path d="M12 2L2 7l10 5 10-5-10-5z" />
          <path d="M2 17l10 5 10-5" />
          <path d="M2 12l10 5 10-5" />
        {:else}
          <rect x="3" y="3" width="18" height="18" rx="1" />
          <path d="M3 12h9v9" />
        {/if}
      </svg>
      <span>{mode === '2d' ? '3D' : '2D'}</span>
    </button>

    <button
      type="button"
      data-testid="mobile-undo"
      aria-label="실행취소"
      disabled={!canUndo}
      onclick={undo}
      class="h-10 shrink-0 flex items-center justify-center gap-1 rounded-xl border border-gray-200 bg-white px-2 text-xs font-medium text-slate-700 active:bg-gray-50 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polyline points="1 4 1 10 7 10" />
        <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
      </svg>
      <span>실행취소</span>
    </button>

    <button
      type="button"
      data-testid="mobile-save-status"
      aria-label={`저장 상태: ${saveMeta.label}`}
      onclick={() => void manualSave()}
      class="h-10 shrink-0 flex items-center justify-center gap-1 rounded-xl border px-2 text-[11px] font-medium transition-colors whitespace-nowrap {saveMeta.text}"
    >
      <span class="w-1.5 h-1.5 rounded-full shrink-0 {saveMeta.dot}" aria-hidden="true"></span>
      <span>{saveMeta.label}</span>
    </button>
  </div>
</nav>
