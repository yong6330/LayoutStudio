<script lang="ts">
  import { resolve } from '$app/paths';
  import { modalDialog, reconcileNativeClose } from '$lib/utils/modalDialog';
  import type { ClientAuthUser } from '$lib/layoutstudio/client/auth';
  import type { NoticeArticle } from '$lib/layoutstudio/notices';
  import NoticeArticleBody from './NoticeArticleBody.svelte';

  interface Props {
    user: ClientAuthUser;
  }

  let { user }: Props = $props();

  let queue = $state<NoticeArticle[]>([]);
  let currentIndex = $state(0);
  let busy = $state(false);
  let error = $state<string | null>(null);
  let bodyEl: HTMLDivElement | undefined = $state();
  let loadedUserId: string | null = null;

  const currentNotice = $derived(currentIndex < queue.length ? queue[currentIndex] : null);

  $effect(() => {
    const activeId = currentNotice?.id;
    if (activeId && bodyEl) {
      bodyEl.scrollTop = 0;
    }
  });

  $effect(() => {
    const targetUserId = user?.id;
    if (!targetUserId || targetUserId === loadedUserId) return;
    loadedUserId = targetUserId;

    const controller = new AbortController();
    queue = [];
    currentIndex = 0;
    error = null;

    void fetch('/api/layoutstudio/notices/pending', {
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return;
        const payload = (await res.json()) as { notices?: unknown };
        if (controller.signal.aborted || loadedUserId !== targetUserId) return;
        if (Array.isArray(payload.notices)) {
          queue = payload.notices as NoticeArticle[];
          currentIndex = 0;
        }
      })
      .catch(() => {
        /* Notice popups are non-blocking enhancements; ignore transient network errors. */
      });

    return () => {
      controller.abort();
    };
  });

  function closeForNow() {
    if (busy || !currentNotice) return;
    error = null;
    currentIndex += 1;
  }

  async function dismissForever() {
    if (busy || !currentNotice) return;
    busy = true;
    error = null;
    const noticeId = currentNotice.id;

    try {
      const res = await fetch(`/api/layoutstudio/notices/${encodeURIComponent(noticeId)}/dismiss`, {
        method: 'POST',
        credentials: 'same-origin',
      });
      if (!res.ok) {
        error = '설정을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.';
        return;
      }
      if (currentNotice?.id === noticeId) {
        currentIndex += 1;
      }
    } catch {
      error = '설정을 저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.';
    } finally {
      busy = false;
    }
  }
</script>

{#if currentNotice}
  <dialog
    use:modalDialog
    aria-labelledby="ls-notice-popup-title"
    aria-modal="true"
    oncancel={(event) => {
      event.preventDefault();
      closeForNow();
    }}
    onclose={(event) => reconcileNativeClose(event, busy, closeForNow)}
    onclick={(event) => {
      if (event.target === event.currentTarget) closeForNow();
    }}
    class="m-auto flex max-h-[calc(100dvh-2rem)] w-[min(40rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white p-0 text-slate-800 shadow-2xl backdrop:bg-slate-900/60 backdrop:backdrop-blur-xs"
  >
    <header class="flex shrink-0 items-center justify-between gap-3 border-b border-gray-100 px-6 py-4">
      <div class="flex items-center gap-2">
        <span class="text-xs font-extrabold tracking-wider text-blue-600">공지사항</span>
        {#if queue.length > 1}
          <span
            class="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700"
            aria-label="공지 순서"
          >
            {currentIndex + 1} / {queue.length}
          </span>
        {/if}
      </div>
      <button
        type="button"
        aria-label="공지 창 닫기"
        onclick={closeForNow}
        disabled={busy}
        class="rounded-lg px-2.5 py-1 text-base leading-none text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:opacity-40"
      >
        ✕
      </button>
    </header>

    <div bind:this={bodyEl} class="min-h-0 flex-1 overflow-y-auto px-6 py-5">
      <NoticeArticleBody
        article={currentNotice}
        nickname={user.nickname}
        titleId="ls-notice-popup-title"
      />
    </div>

    {#if error}
      <p role="alert" class="shrink-0 border-t border-red-200 bg-red-50 px-6 py-2.5 text-xs font-semibold text-red-700">
        {error}
      </p>
    {/if}

    <footer class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-gray-100 px-6 py-4">
      <a
        href={`${resolve('/support')}?id=${encodeURIComponent(currentNotice.id)}`}
        class="text-xs font-semibold text-blue-600 underline hover:text-blue-700"
      >
        고객지원에서 보기
      </a>

      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onclick={dismissForever}
          disabled={busy}
          class="rounded-xl border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-50"
        >
          다시 보지 않기
        </button>
        <button
          type="button"
          onclick={closeForNow}
          disabled={busy}
          class="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-blue-700 disabled:opacity-50"
        >
          닫기
        </button>
      </div>
    </footer>
  </dialog>
{/if}
