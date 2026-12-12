<script lang="ts">
  import { replaceState } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { resolvedTheme, themePreference } from '$lib/stores/theme';
  import { LEGAL_META } from '$lib/layoutstudio/legalContent';
  import {
    formatNoticeDate,
    personalizeNoticeText,
    type NoticeCategory,
  } from '$lib/layoutstudio/notices';
  import NoticeArticleBody from '$lib/layoutstudio/components/NoticeArticleBody.svelte';
  import LegalFooter from '$lib/layoutstudio/components/LegalFooter.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  let searchQuery = $state('');
  let selectedCategory = $state<'' | NoticeCategory>('');
  let selectedId = $state('');
  let lastUrlId: string | null = null;

  const nickname = $derived(data.user?.nickname ?? '회원');

  $effect(() => {
    const urlId = page.url.searchParams.get('id');
    if (urlId !== lastUrlId) {
      lastUrlId = urlId;
      const matched = urlId ? data.notices.find((item) => item.id === urlId) : undefined;
      selectedId = matched?.id ?? data.initialNoticeId;
    }
  });

  const activeNotice = $derived(
    data.notices.find((item) => item.id === selectedId) ??
      data.notices.find((item) => item.id === data.initialNoticeId) ??
      data.notices[0] ??
      null
  );

  const filteredNotices = $derived.by(() => {
    const query = searchQuery.trim().toLocaleLowerCase();
    return data.notices.filter((item) => {
      if (selectedCategory && item.category !== selectedCategory) {
        return false;
      }
      if (!query) return true;
      const searchable = [
        personalizeNoticeText(item.title, nickname),
        item.category,
        ...item.blocks.map(
          (block) =>
            `${personalizeNoticeText(block.heading ?? '', nickname)} ${personalizeNoticeText(block.text, nickname)} ${personalizeNoticeText(block.caption ?? '', nickname)}`
        ),
      ]
        .join(' ')
        .toLocaleLowerCase();
      return searchable.includes(query);
    });
  });

  function selectNotice(id: string) {
    selectedId = id;
    lastUrlId = id;
    replaceState(`${resolve('/support')}?id=${encodeURIComponent(id)}`, page.state);
  }

  function toggleTheme() {
    themePreference.set($resolvedTheme === 'dark' ? 'light' : 'dark');
  }
</script>

<svelte:head>
  <title>고객지원 · LayoutStudio</title>
</svelte:head>

<div class="min-h-screen flex flex-col bg-gray-50 text-slate-800">
  <header class="sticky top-0 z-30 border-b border-gray-200 bg-white/95 backdrop-blur">
    <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
      <div class="flex items-center gap-3.5 min-w-0">
        <a
          href={resolve('/')}
          class="text-xl font-black tracking-tight text-blue-600"
          aria-label="LayoutStudio 홈"
        >
          Layout<span class="text-slate-900 dark:text-white">Studio</span>
        </a>
        <div class="border-l border-gray-200 pl-3.5 leading-tight">
          <strong class="block text-sm font-bold text-gray-900">고객지원</strong>
          <span class="block text-[11px] text-gray-500">Customer Support</span>
        </div>
      </div>

      <nav aria-label="고객지원 상단 메뉴" class="flex items-center gap-2.5 text-xs font-semibold">
        <button
          type="button"
          onclick={toggleTheme}
          aria-label={$resolvedTheme === 'dark' ? '밝은 테마로 전환' : '어두운 테마로 전환'}
          title={$resolvedTheme === 'dark' ? '밝은 테마로 전환' : '어두운 테마로 전환'}
          class="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-gray-200 bg-white text-base text-gray-700 transition-colors hover:bg-gray-100"
        >
          {$resolvedTheme === 'dark' ? '☀' : '☾'}
        </button>

        {#if data.user}
          <a
            href={resolve('/space')}
            class="inline-flex min-h-10 items-center rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-blue-700"
          >
            내 SPACE
          </a>
        {:else}
          <a
            href={`${resolve('/login')}?next=${encodeURIComponent('/space')}`}
            class="inline-flex min-h-10 items-center rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-blue-700"
          >
            로그인
          </a>
        {/if}
      </nav>
    </div>
  </header>

  <main class="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
    <div class="mb-7">
      <p class="text-xs font-extrabold tracking-wider text-blue-600">CUSTOMER SUPPORT</p>
      <h1 class="mt-1 text-3xl font-black tracking-tight text-gray-900 sm:text-4xl">공지사항</h1>
      <p class="mt-2 text-sm text-gray-500">
        LayoutStudio의 새로운 소식과 도면·가구 배치에 필요한 이용 안내를 확인하세요.
      </p>
    </div>

    <div class="grid grid-cols-1 gap-6 md:grid-cols-[290px_minmax(0,1fr)] md:items-start">
      <aside
        aria-label="공지 목록 및 검색"
        class="rounded-2xl border border-gray-200 bg-white p-4 shadow-xs md:sticky md:top-24"
      >
        <div class="space-y-3">
          <label class="block text-xs font-semibold text-gray-600">
            <span>공지 검색</span>
            <input
              type="search"
              bind:value={searchQuery}
              placeholder="궁금한 내용을 검색하세요"
              class="mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-blue-500"
            />
          </label>

          <label class="block text-xs font-semibold text-gray-600">
            <span>분류</span>
            <select
              bind:value={selectedCategory}
              class="mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-blue-500"
            >
              <option value="">전체 공지</option>
              <option value="패치 노트">패치 노트</option>
              <option value="이용 안내">이용 안내</option>
            </select>
          </label>
        </div>

        <div role="list" class="mt-4 space-y-1.5 border-t border-gray-100 pt-3">
          {#if filteredNotices.length === 0}
            <p role="status" class="rounded-xl px-3 py-4 text-xs leading-relaxed text-gray-500">
              검색 결과가 없어요. 다른 검색어나 분류를 선택해 주세요.
            </p>
          {:else}
            {#each filteredNotices as item (item.id)}
              {@const isCurrent = activeNotice?.id === item.id}
              <div role="listitem">
                <a
                  href={`${resolve('/support')}?id=${encodeURIComponent(item.id)}`}
                  aria-current={isCurrent ? 'page' : undefined}
                  onclick={(event) => {
                    event.preventDefault();
                    selectNotice(item.id);
                  }}
                  class="flex flex-col gap-1 rounded-xl border-l-4 px-3 py-3 text-left transition-colors {isCurrent
                    ? 'border-blue-600 bg-blue-50'
                    : 'border-transparent hover:bg-gray-50'}"
                >
                  <span class="text-[11px] font-bold text-blue-600">{item.category}</span>
                  <strong class="text-sm font-bold leading-snug text-gray-900">
                    {personalizeNoticeText(item.title, nickname)}
                  </strong>
                  <span class="text-[11px] text-gray-500">
                    {formatNoticeDate(item.publishedAt, true)} · {item.author}
                  </span>
                </a>
              </div>
            {/each}
          {/if}
        </div>
      </aside>

      <div class="min-w-0 space-y-6">
        <article
          aria-live="polite"
          class="rounded-2xl border border-gray-200 bg-white p-6 shadow-xs sm:p-8"
        >
          {#if activeNotice}
            <NoticeArticleBody article={activeNotice} {nickname} />
          {:else}
            <p class="text-sm text-gray-500">표시할 공지사항이 없습니다.</p>
          {/if}
        </article>

        <section
          aria-labelledby="ls-support-contact-heading"
          class="rounded-2xl border border-gray-200 bg-white p-6 shadow-xs"
        >
          <div class="flex flex-wrap items-start justify-between gap-4">
            <div class="space-y-1.5">
              <p class="text-xs font-extrabold tracking-wider text-blue-600">CONTACT</p>
              <h2 id="ls-support-contact-heading" class="text-lg font-bold text-gray-900">
                문의 및 버그 제보
              </h2>
              <p class="text-xs leading-relaxed text-gray-600 sm:text-sm">
                도면 인식 오류, 기능 제안, 계정 탈퇴 및 개인정보 권리 행사 문의는 운영자 이메일로 보내주세요.
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2.5">
              <a
                href={`mailto:${LEGAL_META.cpoEmail}?subject=${encodeURIComponent('LayoutStudio 문의 및 버그 제보')}`}
                class="inline-flex items-center rounded-xl bg-slate-800 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-slate-700"
              >
                {LEGAL_META.cpoEmail}
              </a>
              <a
                href={resolve('/about')}
                class="inline-flex items-center rounded-xl border border-gray-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-50"
              >
                전체 안내 보기
              </a>
            </div>
          </div>
        </section>
      </div>
    </div>
  </main>

  <LegalFooter />
</div>
