<script lang="ts">
  import {
    formatNoticeDate,
    personalizeNoticeText,
    splitNoticeParagraphLines,
    type NoticeArticle,
  } from '$lib/layoutstudio/notices';

  interface Props {
    article: NoticeArticle;
    nickname?: string | null;
    titleId?: string;
  }

  let { article, nickname = null, titleId }: Props = $props();
</script>

<div>
  <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
    <span class="rounded-full bg-blue-50 px-2.5 py-0.5 font-bold text-blue-700">
      {article.category}
    </span>
    <time datetime={article.publishedAt}>{formatNoticeDate(article.publishedAt)}</time>
    <span>{article.author}</span>
  </div>

  <h2 id={titleId} class="mt-3 text-xl font-extrabold tracking-tight text-gray-900 sm:text-2xl">
    {personalizeNoticeText(article.title, nickname)}
  </h2>

  <div class="mt-6 space-y-6">
    {#each article.blocks as block, blockIdx (`${article.id}-block-${blockIdx}`)}
      <section class="space-y-2">
        {#if block.heading}
          <h3 class="text-base font-bold text-gray-900">
            {personalizeNoticeText(block.heading, nickname)}
          </h3>
        {/if}
        <p class="text-sm leading-7 text-gray-700 break-keep sm:text-[15px]">
          {#each splitNoticeParagraphLines(block.text, nickname, block.emphasis) as line, lineIdx (`${blockIdx}-line-${lineIdx}`)}
            {#each line as seg, segIdx (`${lineIdx}-seg-${segIdx}`)}
              {#if seg.emphasized}
                <strong class="font-bold text-blue-600 dark:text-blue-400">{seg.text}</strong>
              {:else}
                {seg.text}
              {/if}
            {/each}
            {#if lineIdx < block.text.split('\n').length - 1}
              <br />
            {/if}
          {/each}
        </p>
      </section>
    {/each}
  </div>
</div>
