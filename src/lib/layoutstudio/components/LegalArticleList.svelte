<script lang="ts">
  import type { LegalArticle } from '$lib/layoutstudio/legalContent';

  interface Props {
    articles: readonly LegalArticle[];
  }

  let { articles }: Props = $props();
</script>

<div class="space-y-6">
  {#each articles as article (article.id)}
    <section id={article.id} class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
      <h2 class="text-base font-bold text-gray-900">{article.title}</h2>

      {#if article.paragraphs}
        <div class="mt-2.5 space-y-2 text-sm leading-relaxed text-gray-700">
          {#each article.paragraphs as paragraph, idx (`${article.id}-p-${idx}`)}
            <p>{paragraph}</p>
          {/each}
        </div>
      {/if}

      {#if article.bullets}
        <ul class="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-gray-700">
          {#each article.bullets as bullet, idx (`${article.id}-b-${idx}`)}
            <li>{bullet}</li>
          {/each}
        </ul>
      {/if}

      {#if article.table}
        <div class="mt-3 overflow-x-auto rounded-xl border border-gray-200">
          <table class="w-full border-collapse text-left text-xs leading-relaxed">
            <thead class="bg-gray-50 text-gray-700">
              <tr>
                {#each article.table.headers as header (header)}
                  <th class="border-b border-gray-200 px-3 py-2.5 font-semibold">{header}</th>
                {/each}
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100 text-gray-700">
              {#each article.table.rows as row, rIdx (`${article.id}-r-${rIdx}`)}
                <tr>
                  {#each row as cell, cIdx (`${article.id}-r-${rIdx}-c-${cIdx}`)}
                    <td class="px-3 py-2.5 align-top">{cell}</td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}

      {#if article.subheadings}
        <div class="mt-4 space-y-3">
          {#each article.subheadings as sub (sub.title)}
            <div class="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <h3 class="text-sm font-bold text-gray-900">{sub.title}</h3>
              {#if sub.paragraphs}
                <div class="mt-1.5 space-y-1.5 text-xs leading-relaxed text-gray-700">
                  {#each sub.paragraphs as p, idx (`${sub.title}-p-${idx}`)}
                    <p>{p}</p>
                  {/each}
                </div>
              {/if}
              {#if sub.bullets}
                <ul class="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-gray-700">
                  {#each sub.bullets as b, idx (`${sub.title}-b-${idx}`)}
                    <li>{b}</li>
                  {/each}
                </ul>
              {/if}
            </div>
          {/each}
        </div>
      {/if}
    </section>
  {/each}
</div>
