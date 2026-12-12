<script lang="ts">
  import { resolve } from '$app/paths';
  import { LEGAL_META, OPEN_SOURCE_SUMMARY_ITEMS } from '$lib/layoutstudio/legalContent';
  import LegalFooter from '$lib/layoutstudio/components/LegalFooter.svelte';
</script>

<svelte:head>
  <title>전체 안내 · LayoutStudio</title>
</svelte:head>

<div class="min-h-screen flex flex-col bg-gray-50 text-slate-800">
  <header class="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-700 text-white shadow-sm">
    <div class="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4 px-6 py-4">
      <div>
        <h1 class="text-xl font-bold tracking-tight">LayoutStudio 안내 및 법적 고지</h1>
        <p class="mt-0.5 text-xs text-white/65">
          고객지원 · 이용안내 · 개인정보처리방침 · 이용약관 · 오픈소스 라이선스 · 제작자 정보
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <a
          href={resolve('/')}
          class="rounded-lg border border-white/25 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/10"
        >
          ← 랜딩 페이지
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
    <!-- Customer Support -->
    <section id="support" class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
      <h2 class="text-lg font-bold text-gray-900">고객지원 (Support)</h2>
      <p class="mt-2 text-sm leading-relaxed text-gray-600">
        LayoutStudio 이용 중 발생한 버그 제보, 기능 개선 제안, 계정 탈퇴, 데이터 삭제 및 개인정보 권리 행사(열람·정정·삭제·처리정지·전송요구)는 아래 운영자 이메일로 문의하거나
        <a href={resolve('/support')} class="font-semibold text-blue-600 underline hover:text-blue-700">고객지원 · 공지사항 허브</a>에서 업데이트 소식을 확인해 주세요.
      </p>
      <div class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 text-sm">
        <div class="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p class="text-xs font-semibold text-blue-600">이메일 문의 전용</p>
          <p class="mt-1 font-bold text-gray-900">
            <a href={`mailto:${LEGAL_META.cpoEmail}`} class="underline hover:text-blue-600">
              {LEGAL_META.cpoEmail}
            </a>
          </p>
          <p class="mt-1 text-xs text-gray-500">
            운영자 및 개인정보 보호책임자: {LEGAL_META.cpoName} ({LEGAL_META.operator})
          </p>
        </div>
        <div class="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-gray-600">
          <p class="font-bold text-gray-900">내 데이터 직접 삭제 · 권리 행사</p>
          <p class="mt-1">
            저장한 프로젝트와 업로드 도면 이미지는 <a href={resolve('/space')} class="font-semibold text-blue-600 underline">내 SPACE</a>에서 직접 삭제할 수 있습니다.
            회원 탈퇴 및 개인정보 전송요구(제35조의2)는 이메일로 요청하시면 확인 후 지체 없이 처리합니다.
          </p>
        </div>
      </div>
    </section>

    <!-- User Guide -->
    <section id="guide" class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
      <h2 class="text-lg font-bold text-gray-900">이용안내 (User Guide)</h2>
      <p class="mt-2 text-sm leading-relaxed text-gray-600">
        <strong>LayoutStudio</strong>는 한국 아파트·주거 공간에 맞춘 2D/3D 평면도 및 가구 배치 웹 플래너입니다.
        가입 후 개인 워크스페이스인 <strong>SPACE</strong>(<code>/space</code>)에서 아파트 검색, AI 자동 2D·3D 변환, 가구 배치와 공유를 바로 진행할 수 있습니다.
      </p>
      <ol class="mt-4 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-gray-700">
        <li>
          <strong>아파트 이름 검색 · 도면 매칭:</strong> 내 SPACE(<code>/space</code>)에서 아파트 단지명을 검색해 전용면적별 등록 도면이나 한국 표준 평형(23㎡~102㎡)으로 즉시 시작합니다.
        </li>
        <li>
          <strong>AI 자동 2D·3D 변환 / 내 도면 실측 맞추기:</strong> 보유한 도면 이미지를 올리면 AI/CV 도면 벡터화로 벽·문·방을 자동 생성하거나,
          <code>평면도에 맞추기</code> 도구로 두 지점의 실제 거리를 지정해 실측 스케일로 보정할 수 있습니다.
        </li>
        <li>
          <strong>한국 주거 가구 배치 · v0.1 JSON 가져오기:</strong> 한국 주거 규격 프리셋(침대, 소파, 식탁, 냉장고, 워시타워 등)과 3D 카탈로그를 2D/3D로 배치하며, 기존 LayoutStudio v0.1 JSON 파일도 자동 변환해 불러옵니다.
        </li>
        <li>
          <strong>저장 및 공유 (배경 이미지 자동 제외):</strong> 모든 프로젝트와 업로드 도면은 계정 SPACE에 동기화됩니다.
          읽기 전용 <code>공유 링크</code>를 발급하거나, <code>공유 템플릿으로 공개</code>·<code>아파트 도면 등록</code> 시 업로드 배경 도면 이미지는 자동으로 제거되고 벡터 구조만 공유됩니다.
        </li>
      </ol>
    </section>

    <!-- Legal Notices -->
    <section id="legal" class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
      <h2 class="text-lg font-bold text-gray-900">법적 고지 (개인정보처리방침 · 이용약관)</h2>
      <p class="mt-2 text-sm text-gray-600">
        LayoutStudio는 「개인정보 보호법」(2025.4.21 작성지침 및 2026.9.11 시행 개정법)과 「약관의 규제에 관한 법률」을 준수하여 아래 법적 문서를 공개합니다.
      </p>
      <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div class="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div>
            <h3 class="text-sm font-bold text-gray-900">개인정보처리방침</h3>
            <p class="mt-1.5 text-xs leading-relaxed text-gray-600">
              필수 수집 항목(닉네임, 이메일, scrypt 비밀번호 해시, 동의 일시, 세션 쿠키), 6카드 라벨링 요약, Cloudflare 국외 경유 고지, 전송요구권(제35조의2) 및 파기 절차를 안내합니다.
            </p>
          </div>
          <a
            href={resolve('/privacy')}
            class="mt-3 inline-flex w-fit items-center rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
          >
            개인정보처리방침 전문 보기 →
          </a>
        </div>

        <div class="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div>
            <h3 class="text-sm font-bold text-gray-900">이용약관</h3>
            <p class="mt-1.5 text-xs leading-relaxed text-gray-600">
              LayoutStudio 서비스 및 SPACE 워크스페이스 정의, 만 14세 이상 회원가입, 이용자 도면 저작권과 공유 시 배경 이미지 자동 제거 정책, 무료 서비스 책임 제한을 안내합니다.
            </p>
          </div>
          <a
            href={resolve('/terms')}
            class="mt-3 inline-flex w-fit items-center rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
          >
            이용약관 전문 보기 →
          </a>
        </div>
      </div>
    </section>

    <!-- Open Source Licenses -->
    <section id="licenses" class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
      <h2 class="text-lg font-bold text-gray-900">오픈소스 라이선스 고지 (Open Source Notices)</h2>
      <p class="mt-2 text-sm text-gray-600">
        LayoutStudio는 퍼미시브 라이선스 오픈소스 소프트웨어를 통합·참조하여 구축되었습니다.
      </p>

      <div class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {#each OPEN_SOURCE_SUMMARY_ITEMS as item (item.name)}
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div class="flex items-start justify-between gap-2">
              <h3 class="text-sm font-bold text-gray-900">{item.name}</h3>
              <span class="shrink-0 rounded-full bg-green-100 px-2.5 py-0.5 text-[11px] font-semibold text-green-700">
                {item.license}
              </span>
            </div>
            <p class="mt-1.5 text-xs leading-relaxed text-gray-600">{item.description}</p>
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              class="mt-2 inline-block break-all text-xs text-blue-600 underline"
            >
              {item.url}
            </a>
          </div>
        {/each}
      </div>

      <div class="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-bold text-gray-900">openPlan3D (laanlabs/openPlan3D) 전문</h3>
            <p class="text-xs text-gray-600">
              Repository:
              <a
                href="https://github.com/laanlabs/openPlan3D"
                target="_blank"
                rel="noopener noreferrer"
                class="text-blue-600 underline"
              >https://github.com/laanlabs/openPlan3D</a>
              · Commit: <code>05e792bdbb378dd32e9fbe024636d8cea7a7d13d</code>
            </p>
          </div>
          <span class="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-700">
            MIT License
          </span>
        </div>

        <pre class="mt-3 overflow-x-auto whitespace-pre-wrap rounded-lg border border-gray-200 bg-white p-3.5 font-mono text-[11px] leading-relaxed text-gray-700">MIT License

Copyright (c) 2026 theLodgeStudio

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.</pre>
      </div>

      <div class="mt-4 text-xs text-gray-500">
        <p class="font-semibold text-gray-700">v0.1.0-alpha 아카이브 당시 참고 및 사용 라이브러리:</p>
        <p class="mt-1">
          Fabric.js (MIT) · Tesseract.js (Apache-2.0) · Lucide (ISC) · Three.js (MIT) · SvelteKit (MIT)
        </p>
      </div>
    </section>

    <!-- Creator Info -->
    <section id="creator" class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
      <h2 class="text-lg font-bold text-gray-900">제작자 정보 (Creator)</h2>
      <div class="mt-3 space-y-2 text-sm text-gray-700">
        <p class="text-base font-bold text-gray-900">ONESTUDIO · 용석희 / YONG Seokhee</p>
        <ul class="space-y-1 text-gray-600">
          <li>소속: 연세대학교 미래캠퍼스 소프트웨어학부 24학번 (YONSEI University MIRAE CAMPUS SW '24)</li>
          <li>ONESTUDIO 이메일: <a href={`mailto:${LEGAL_META.cpoEmail}`} class="text-blue-600 underline">{LEGAL_META.cpoEmail}</a></li>
          <li>YONSEI 이메일: <a href={`mailto:${LEGAL_META.creatorEmailYonsei}`} class="text-blue-600 underline">{LEGAL_META.creatorEmailYonsei}</a></li>
        </ul>
        <p class="pt-1 text-xs text-gray-500">
          LayoutStudio는 ONESTUDIO의 프로젝트입니다. 개발 과정에서 오픈소스를 참고했고 AI 코딩 보조 도구를 활용했습니다.
        </p>
      </div>
    </section>
  </main>

  <LegalFooter />
</div>
