<script lang="ts">
  import { resolve } from '$app/paths';
  import {
    LEGAL_META,
    PRIVACY_ARTICLES,
    PRIVACY_LABELING_CARDS,
    PRIVACY_REVISION_HISTORY,
    RELIEF_AGENCIES,
  } from '$lib/layoutstudio/legalContent';
  import LegalArticleList from '$lib/layoutstudio/components/LegalArticleList.svelte';
  import LegalFooter from '$lib/layoutstudio/components/LegalFooter.svelte';

  let openCards = $state<Record<string, boolean>>({});
  const allExpanded = $derived(
    PRIVACY_LABELING_CARDS.every((card) => Boolean(openCards[card.id]))
  );

  function toggleCard(id: string) {
    openCards = { ...openCards, [id]: !openCards[id] };
  }

  function toggleAllCards() {
    const nextState = !allExpanded;
    const next: Record<string, boolean> = {};
    for (const card of PRIVACY_LABELING_CARDS) {
      next[card.id] = nextState;
    }
    openCards = next;
  }
</script>

<svelte:head>
  <title>개인정보처리방침 · LayoutStudio</title>
</svelte:head>

<div class="min-h-screen flex flex-col bg-gray-50 text-slate-800">
  <header class="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-700 text-white shadow-sm">
    <div class="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4 px-6 py-4">
      <div>
        <h1 class="text-xl font-bold tracking-tight">LayoutStudio 개인정보처리방침</h1>
        <p class="mt-0.5 text-xs text-white/65">
          시행일 {LEGAL_META.effectiveDate} · 최종 개정일 {LEGAL_META.lastRevisedDate} · {LEGAL_META.operator}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <a
          href={resolve('/')}
          class="rounded-lg border border-white/25 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/10"
        >
          ← 랜딩 페이지
        </a>
        <a
          href={resolve('/terms')}
          class="rounded-lg border border-white/25 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/10"
        >
          이용약관
        </a>
        <a
          href={resolve('/about')}
          class="rounded-lg border border-white/25 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/10"
        >
          전체 안내
        </a>
        <a
          href={resolve('/space')}
          class="rounded-lg bg-blue-500 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-600"
        >
          내 SPACE →
        </a>
      </div>
    </div>
  </header>

  <main class="mx-auto w-full max-w-4xl flex-1 space-y-8 px-6 py-8">
    <!-- 6-card Labeling Summary -->
    <section aria-labelledby="privacy-labeling-heading" class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="privacy-labeling-heading" class="text-lg font-bold text-gray-900">
            핵심 개인정보 처리 현황 한눈에 보기 (라벨링)
          </h2>
          <p class="text-xs text-gray-500">
            각 카드를 클릭하면 세부 처리 내용을 확인할 수 있습니다.
          </p>
        </div>
        <button
          type="button"
          onclick={toggleAllCards}
          class="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
        >
          {allExpanded ? '상세 모두 접기' : '상세 모두 펼치기'}
        </button>
      </div>

      <div class="grid gap-px overflow-hidden rounded-2xl border border-gray-200 bg-gray-200 sm:grid-cols-2 lg:grid-cols-3">
        {#each PRIVACY_LABELING_CARDS as card (card.id)}
          {@const expanded = Boolean(openCards[card.id])}
          <button
            type="button"
            aria-expanded={expanded}
            onclick={() => toggleCard(card.id)}
            class="flex flex-col items-start justify-start bg-white p-5 text-left transition-colors hover:bg-gray-50"
          >
            <div class="flex w-full items-center justify-between gap-2">
              <span class="text-xs font-bold tracking-wide text-blue-600">
                {card.title}
              </span>
              <span class="text-[11px] font-medium text-gray-400">
                {expanded ? '접기 −' : '자세히 +'}
              </span>
            </div>
            <p class="mt-2 text-sm font-semibold text-gray-900">{card.summary}</p>
            {#if expanded}
              <ul class="mt-3 w-full space-y-1.5 border-t border-gray-100 pt-3 text-xs leading-relaxed text-gray-600">
                {#each card.detail as line, idx (`${card.id}-d-${idx}`)}
                  <li>• {line}</li>
                {/each}
              </ul>
            {/if}
          </button>
        {/each}
      </div>
    </section>

    <!-- Articles 1 to 13 -->
    <LegalArticleList articles={PRIVACY_ARTICLES} />

    <!-- Relief Agencies -->
    <section aria-labelledby="privacy-relief-heading" class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
      <h2 id="privacy-relief-heading" class="text-base font-bold text-gray-900">
        권익침해 구제기관 안내
      </h2>
      <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {#each RELIEF_AGENCIES as agency (agency.name)}
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
            <p class="font-bold text-gray-900">{agency.name}</p>
            <p class="mt-1 text-gray-700">연락처: {agency.phone}</p>
            <a
              href={agency.url}
              target="_blank"
              rel="noopener noreferrer"
              class="mt-1 inline-block text-blue-600 underline"
            >
              {agency.url}
            </a>
          </div>
        {/each}
      </div>
    </section>

    <!-- Revision History -->
    <section aria-labelledby="privacy-history-heading" class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
      <h2 id="privacy-history-heading" class="text-base font-bold text-gray-900">
        개인정보 처리방침 변경 및 개정 이력
      </h2>
      <p class="mt-2 text-sm leading-relaxed text-gray-700">
        본 개인정보 처리방침은 시행일로부터 적용되며, 법령 및 서비스 정책에 따른 변경 내용의 추가·삭제 및 정정이 있는 경우에는 변경사항의 시행 7일 전(중요한 변경은 30일 전)부터 서비스 공지를 통해 고지합니다.
      </p>
      <ul class="mt-3 list-disc space-y-1.5 pl-5 text-sm text-gray-700">
        {#each PRIVACY_REVISION_HISTORY as entry (entry.date)}
          <li><strong>{entry.date}</strong> — {entry.description}</li>
        {/each}
      </ul>
      <p class="mt-4 text-xs text-gray-500">
        본 개인정보 처리방침은 {LEGAL_META.effectiveDate}부터 시행됩니다.
      </p>
    </section>
  </main>

  <LegalFooter />
</div>
