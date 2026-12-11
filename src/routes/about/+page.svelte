<script lang="ts">
  import { resolve } from '$app/paths';
  import LegalFooter from '$lib/layoutstudio/components/LegalFooter.svelte';
</script>

<div class="min-h-screen flex flex-col bg-gray-50 text-slate-800">
  <header class="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-700 text-white shadow-sm">
    <div class="mx-auto flex max-w-4xl items-center justify-between gap-4 px-6 py-4">
      <div>
        <h1 class="text-xl font-bold tracking-tight">LayoutStudio SPACE 안내 및 법적 고지</h1>
        <p class="mt-0.5 text-xs text-white/65">
          이용안내 · 개인정보처리방침 · 제작자 정보 · 오픈소스 라이선스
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
    <!-- User Guide -->
    <section id="guide" class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
      <h2 class="text-lg font-bold text-gray-900">이용 안내 (User Guide)</h2>
      <p class="mt-2 text-sm leading-relaxed text-gray-600">
        <strong>LayoutStudio SPACE</strong>는 한국 아파트·주거 공간에 맞춘 2D/3D 평면도 및 가구 배치 웹 플래너입니다.
        표준 한국형 평면도 템플릿으로 즉시 시작하거나, 보유한 도면 이미지를 올려 실측 축척을 맞춘 뒤 가구를 배치하고 3D로 확인할 수 있습니다.
      </p>
      <ol class="mt-4 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-gray-700">
        <li>
          <strong>템플릿 또는 내 도면으로 시작:</strong> 내 SPACE(<code>/space</code>)에서 23㎡~102㎡ 한국 아파트 표준 템플릿을 선택하거나,
          <code>내 도면 이미지로 시작</code>을 눌러 PNG/JPEG/WebP 도면 이미지를 바로 불러옵니다.
        </li>
        <li>
          <strong>실측 축척 맞추기:</strong> 도면 이미지를 불러오면 상단의 <code>평면도에 맞추기</code> 도구가 열립니다.
          도면 위의 두 지점을 클릭하고 실제 거리(cm 또는 m)를 입력하면 실제 크기로 축척이 맞춰집니다.
        </li>
        <li>
          <strong>v0.1 JSON 가져오기:</strong> 기존 LayoutStudio v0.1 JSON 파일을 업로드하면 mm 좌표를 cm 기반 2D/3D 프로젝트로 자동 변환합니다.
        </li>
        <li>
          <strong>저장 및 공유:</strong> 로그인된 계정에 모든 프로젝트와 업로드 도면이 자동 동기화되며, PC와 모바일에서 이어서 편집할 수 있습니다.
          편집기 상단에서 읽기 전용 <code>공유 링크</code>를 발급하거나, <code>공유 템플릿으로 공개(배경 이미지 자동 제외)</code>로 벡터 평면을 공유할 수 있습니다.
        </li>
      </ol>
    </section>

    <!-- Creator Info -->
    <section id="creator" class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
      <h2 class="text-lg font-bold text-gray-900">제작자 정보 (Creator)</h2>
      <div class="mt-3 space-y-2 text-sm text-gray-700">
        <p class="text-base font-bold text-gray-900">ONE STUDIO · 용석희 / YONG Seokhee</p>
        <ul class="space-y-1 text-gray-600">
          <li>소속: 연세대학교 미래캠퍼스 소프트웨어학부 24학번 (YONSEI University MIRAE CAMPUS SW '24)</li>
          <li>ONESTUDIO 이메일: <a href="mailto:yong6330@onestudio.kr" class="text-blue-600 underline">yong6330@onestudio.kr</a></li>
          <li>YONSEI 이메일: <a href="mailto:yong6330@yonsei.ac.kr" class="text-blue-600 underline">yong6330@yonsei.ac.kr</a></li>
        </ul>
        <p class="pt-1 text-xs text-gray-500">
          LayoutStudio는 ONE STUDIO의 프로젝트입니다. 개발 과정에서 오픈소스를 참고했고 AI 코딩 보조 도구를 활용했습니다.
        </p>
      </div>
    </section>

    <!-- Privacy Policy -->
    <section id="privacy" class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
      <h2 class="text-lg font-bold text-gray-900">개인정보처리방침 (Privacy Policy)</h2>
      <div class="mt-3 space-y-3 text-sm leading-relaxed text-gray-700">
        <p>
          <strong>LayoutStudio SPACE</strong>는 비회원 로컬 모드와 선택적 계정 동기화 모드를 제공합니다.
        </p>
        <ul class="list-disc space-y-1.5 pl-5 text-gray-600">
          <li>
            <strong>비회원(로컬 저장) 모드:</strong> 도면 데이터, 가구 배치, 배경 이미지, 설정값은 사용자의 브라우저 저장소(IndexedDB/LocalStorage)에만 저장되며 서버로 전송되지 않습니다.
          </li>
          <li>
            <strong>회원 로그인(동기화) 모드:</strong> 닉네임, 암호화된 비밀번호 해시(scrypt), HttpOnly 세션 토큰 해시, 사용자가 저장한 프로젝트 데이터 및 업로드한 도면 이미지가 서비스 서버의 SQLite 데이터베이스와 지정된 데이터 디렉터리에 저장됩니다.
          </li>
          <li>
            <strong>공유 링크 및 공개 템플릿:</strong> 사용자가 명시적으로 <code>공유 링크</code>를 생성한 프로젝트만 토큰 URL을 통해 읽기 전용으로 열람·복제할 수 있습니다.
            <code>공유 템플릿</code> 공개 시 업로드된 배경 도면 이미지와 항목 사진은 서버와 클라이언트에서 자동으로 제외되며 벡터 구조만 공개됩니다.
          </li>
          <li>
            <strong>삭제 및 제3자 제공:</strong> 사용자는 내 프로젝트를 직접 삭제할 수 있으며(연결된 업로드 이미지 파일도 함께 삭제), 저장된 프로젝트 데이터를 외부 제3자에게 판매하거나 제공하지 않습니다.
          </li>
        </ul>
      </div>
    </section>

    <!-- Open Source Licenses -->
    <section id="licenses" class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
      <h2 class="text-lg font-bold text-gray-900">오픈소스 라이선스 고지 (Open Source Notices)</h2>
      <p class="mt-2 text-sm text-gray-600">
        LayoutStudio SPACE는 퍼미시브 라이선스 오픈소스 소프트웨어인
        <strong>laanlabs/openPlan3D</strong>를 코어 2D/3D 엔진으로 통합하여 구축되었습니다.
      </p>

      <div class="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-bold text-gray-900">openPlan3D (laanlabs/openPlan3D)</h3>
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

      <div class="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-bold text-gray-900">OpenBIM-FloorPlan-AI (Chunling1/OpenBIM-FloorPlan-AI)</h3>
            <p class="text-xs text-gray-600">
              Repository:
              <a
                href="https://github.com/Chunling1/OpenBIM-FloorPlan-AI"
                target="_blank"
                rel="noopener noreferrer"
                class="text-blue-600 underline"
              >https://github.com/Chunling1/OpenBIM-FloorPlan-AI</a>
              · 도면 이미지 AI 세그멘테이션 사이드카 및 HSV 필터링 참조
            </p>
          </div>
          <span class="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-700">
            MIT License
          </span>
        </div>
        <p class="mt-2 text-xs text-gray-600">
          서버 내장 이미지 벡터화 디코더: <strong>pngjs</strong> (MIT) · <strong>jpeg-js</strong> (BSD-3-Clause)
        </p>
      </div>

      <div class="mt-4 text-xs text-gray-500">
        <p class="font-semibold text-gray-700">v0.1.0-alpha 아카이브 당시 참고 및 사용 라이브러리:</p>
        <p class="mt-1">
          Fabric.js (MIT) · Tesseract.js (Apache-2.0) · Lucide (ISC) · Three.js (MIT) · SvelteKit (MIT)
        </p>
      </div>
    </section>
  </main>

  <LegalFooter />
</div>
