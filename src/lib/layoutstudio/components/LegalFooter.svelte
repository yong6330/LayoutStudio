<script lang="ts">
  import { resolve } from '$app/paths';
</script>

<footer class="border-t border-gray-200 bg-white py-6 text-xs text-gray-500">
  <div class="mx-auto flex max-w-6xl flex-col gap-3 px-6 sm:flex-row sm:items-center sm:justify-between">
    <div class="space-y-1">
      <p class="font-semibold text-gray-700">
        LayoutStudio SPACE · ONE STUDIO (용석희 / YONG Seokhee)
      </p>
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
      <a href={resolve('/about')} class="hover:text-blue-600 hover:underline">이용안내</a>
      <a href={`${resolve('/about')}#privacy`} class="hover:text-blue-600 hover:underline">개인정보처리방침</a>
      <a href={`${resolve('/about')}#creator`} class="hover:text-blue-600 hover:underline">제작자 정보</a>
      <a href={`${resolve('/about')}#licenses`} class="hover:text-blue-600 hover:underline">오픈소스 라이선스</a>
    </nav>
  </div>
</footer>
