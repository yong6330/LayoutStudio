<script lang="ts">
  import { modalDialog, reconcileNativeClose } from '$lib/utils/modalDialog';

  interface Props {
    open?: boolean;
    projectName?: string;
    serverVersion?: number | null;
    serverUpdatedAt?: string | null;
    busy?: boolean;
    error?: string | null;
    onLoadLatest: () => void | Promise<void>;
    onSaveAsCopy: () => void | Promise<void>;
    onOverwrite: () => void | Promise<void>;
    onClose?: () => void;
  }

  let {
    open = true,
    projectName = '',
    serverVersion = null,
    serverUpdatedAt = null,
    busy = false,
    error = null,
    onLoadLatest,
    onSaveAsCopy,
    onOverwrite,
    onClose,
  }: Props = $props();

  let formattedUpdatedAt = $derived.by(() => {
    if (!serverUpdatedAt) return null;
    const parsed = new Date(serverUpdatedAt);
    if (!Number.isFinite(parsed.getTime())) return serverUpdatedAt;
    return parsed.toLocaleString('ko-KR');
  });
</script>

{#if open}
  <dialog
    use:modalDialog
    aria-labelledby="ls-conflict-title"
    aria-describedby="ls-conflict-description"
    oncancel={(event) => {
      if (busy) event.preventDefault();
      else onClose?.();
    }}
    onclose={(event) => reconcileNativeClose(event, busy, onClose)}
    class="m-auto w-[32rem] max-w-[calc(100vw-2rem)] max-h-[85vh] rounded-2xl bg-white p-0 shadow-2xl backdrop:bg-black/50"
  >
    <div class="flex max-h-[85vh] flex-col text-slate-800">
      <div class="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
        <div>
          <h2 id="ls-conflict-title" class="text-lg font-semibold text-slate-900">
            다른 기기 또는 탭에서 수정되었습니다
          </h2>
          <p id="ls-conflict-description" class="mt-1 text-sm text-slate-600">
            {#if projectName}
              “{projectName}” 프로젝트의 서버 버전이 현재 편집 중인 버전보다 최신입니다.
            {:else}
              서버에 저장된 프로젝트 버전이 현재 편집 중인 버전보다 최신입니다.
            {/if}
          </p>
        </div>
        {#if onClose}
          <button
            type="button"
            aria-label="닫기"
            onclick={onClose}
            disabled={busy}
            class="rounded px-2 py-1 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
          >
            ✕
          </button>
        {/if}
      </div>

      <div class="space-y-4 overflow-y-auto px-5 py-4 text-sm">
        {#if serverVersion !== null || formattedUpdatedAt}
          <div class="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-amber-900">
            {#if serverVersion !== null}
              <p class="font-medium">서버 최신 버전: v{serverVersion}</p>
            {/if}
            {#if formattedUpdatedAt}
              <p class="mt-0.5 text-xs text-amber-800">마지막 서버 저장 시각: {formattedUpdatedAt}</p>
            {/if}
          </div>
        {/if}

        <ul class="space-y-1.5 text-xs text-slate-600">
          <li><strong>최신 버전 불러오기</strong>: 서버에 저장된 최신 도면을 열어 이어서 편집합니다. (현재 미저장 변경사항은 사라집니다)</li>
          <li><strong>사본으로 저장</strong>: 현재 작업 내용을 새 프로젝트 사본으로 안전하게 보관합니다.</li>
          <li><strong>현재 내용으로 덮어쓰기</strong>: 서버의 최신 버전을 현재 작업 내용으로 덮어씁니다.</li>
        </ul>

        {#if error}
          <p role="alert" class="rounded-lg bg-red-50 p-3 text-sm text-red-900">{error}</p>
        {/if}
      </div>

      <div class="flex flex-col-reverse gap-2 border-t border-slate-100 px-5 py-4 sm:flex-row sm:flex-wrap sm:justify-end">
        <button
          type="button"
          onclick={onLoadLatest}
          disabled={busy}
          class="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          최신 버전 불러오기
        </button>
        <button
          type="button"
          onclick={onSaveAsCopy}
          disabled={busy}
          class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
        >
          사본으로 저장
        </button>
        <button
          type="button"
          onclick={onOverwrite}
          disabled={busy}
          class="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-40"
        >
          현재 내용으로 덮어쓰기
        </button>
      </div>
    </div>
  </dialog>
{/if}
