<script lang="ts">
  import { resolve } from '$app/paths';
  import { LEGAL_META, TERMS_ARTICLES } from '$lib/layoutstudio/legalContent';
  import LegalArticleList from '$lib/layoutstudio/components/LegalArticleList.svelte';
  import LegalFooter from '$lib/layoutstudio/components/LegalFooter.svelte';
</script>

<svelte:head>
  <title>이용약관 · LayoutStudio</title>
</svelte:head>

<div class="min-h-screen flex flex-col bg-gray-50 text-slate-800">
  <header class="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-700 text-white shadow-sm">
    <div class="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4 px-6 py-4">
      <div>
        <h1 class="text-xl font-bold tracking-tight">LayoutStudio 이용약관</h1>
        <p class="mt-0.5 text-xs text-white/65">
          시행일 {LEGAL_META.effectiveDate} · {LEGAL_META.operator}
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
          href={resolve('/privacy')}
          class="rounded-lg border border-white/25 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/10"
        >
          개인정보처리방침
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

  <main class="mx-auto w-full max-w-4xl flex-1 space-y-6 px-6 py-8">
    <LegalArticleList articles={TERMS_ARTICLES} />

    <section class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
      <h2 class="text-base font-bold text-gray-900">부칙</h2>
      <p class="mt-2 text-sm text-gray-700">
        본 약관은 {LEGAL_META.effectiveDate}부터 시행합니다.
      </p>
    </section>
  </main>

  <LegalFooter />
</div>
