<script lang="ts">
  import { resolve } from '$app/paths';
  import OneStudioLogo from './OneStudioLogo.svelte';
</script>

<footer class="border-t border-gray-200 bg-white py-6 text-xs text-gray-500">
  <div class="mx-auto flex max-w-6xl flex-col gap-3 px-6 sm:flex-row sm:items-center sm:justify-between">
    <div class="space-y-1.5">
      <div class="flex flex-wrap items-center gap-2.5">
        <OneStudioLogo />
        <span class="font-semibold text-gray-700">LayoutStudio</span>
        <span class="text-gray-400">· 용석희 / YONG Seokhee</span>
      </div>
      <p>
        Core 2D/3D engine based on
        <a
          href="https://github.com/laanlabs/openPlan3D"
          target="_blank"
          rel="noopener noreferrer"
          class="underline hover:text-gray-700"
        >laanlabs/openPlan3D</a>
        (MIT License, Copyright © 2026 theLodgeStudio).
      </p>
    </div>

    <nav aria-label="서비스 정보 및 약관" class="flex flex-wrap items-center gap-4 font-medium text-gray-600">
      <a href={`${resolve('/about')}#support`} class="hover:text-blue-600 hover:underline">고객지원</a>
      <a href={`${resolve('/about')}#guide`} class="hover:text-blue-600 hover:underline">이용안내</a>
      <a href={resolve('/privacy')} class="hover:text-blue-600 hover:underline">개인정보처리방침</a>
      <a href={resolve('/about')} class="hover:text-blue-600 hover:underline">전체 안내</a>
    </nav>
  </div>
</footer>
