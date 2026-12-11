<script lang="ts">
  import { onDestroy } from 'svelte';
  import { asset, resolve } from '$app/paths';
  import type { ClientAuthUser } from '$lib/layoutstudio/client/auth';
  import {
    LANDING_CONCEPTS,
    LANDING_DOCS,
    LANDING_FEATURES,
    LANDING_ROADMAP,
    LANDING_STEPS,
    LANDING_TECH_PILLS,
    type LandingDocId,
  } from '$lib/layoutstudio/landingData';

  interface Props {
    user: ClientAuthUser | null;
    onOpenAuth: (mode?: 'login' | 'register') => void;
    onLogout: () => void | Promise<void>;
  }

  let { user, onOpenAuth, onLogout }: Props = $props();

  let rootEl: HTMLDivElement | undefined = $state();
  let activeDemoStep = $state<'0' | '1' | '2' | '3' | '4'>('0');
  let demoLoading = $state(false);
  let demoTimer: ReturnType<typeof setTimeout> | null = null;

  let activeDocId = $state<LandingDocId | null>(null);
  let avatarFallback = $state(false);
  let donationNotice = $state(false);

  onDestroy(() => {
    if (demoTimer) clearTimeout(demoTimer);
  });

  function handlePointerMove(event: PointerEvent) {
    if (!rootEl) return;
    rootEl.style.setProperty('--mouse-x', `${event.clientX}px`);
    rootEl.style.setProperty('--mouse-y', `${event.clientY}px`);
  }

  function activateDemoStep(step: '1' | '2' | '3' | '4') {
    if (demoTimer) clearTimeout(demoTimer);
    demoLoading = true;
    demoTimer = setTimeout(() => {
      activeDemoStep = step;
      demoLoading = false;
    }, 520);
  }

  function resetDemoStep() {
    if (demoTimer) {
      clearTimeout(demoTimer);
      demoTimer = null;
    }
    demoLoading = false;
    activeDemoStep = '0';
  }

  function openDocModal(id: LandingDocId) {
    activeDocId = id;
  }

  function closeDocModal() {
    activeDocId = null;
  }

  function handleWindowKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && activeDocId !== null) {
      activeDocId = null;
    }
  }

  const activeDoc = $derived(activeDocId ? LANDING_DOCS[activeDocId] : null);
</script>

<svelte:window onkeydown={handleWindowKeydown} onpointermove={handlePointerMove} />

<div class="ls-landing" bind:this={rootEl}>
  <div class="pointer-glow" aria-hidden="true"></div>

  <header class="site-header">
    <a class="brand" href="#top" aria-label="LayoutStudio SPACE 홈">
      <span class="brand-word">Layout<span>Studio</span></span>
      <span class="engine-mark">SPACE</span>
    </a>

    <nav class="site-nav" aria-label="랜딩 페이지 메뉴">
      <a href="#features">기능</a>
      <a href="#structure">구조</a>
      <a href="#how-to-use">이용 방법</a>
      <a href="#roadmap">다음 단계</a>
      <a href="#creator">ONE STUDIO</a>
      <a href="#support">문의</a>
      <a href="#join">Join Us</a>
    </nav>

    <div class="header-actions">
      {#if user}
        <span class="user-badge" title={user.username}>● {user.username}</span>
        <button type="button" class="ghost-btn" onclick={onLogout}>로그아웃</button>
        <a class="primary-btn" href={resolve('/space')}>내 SPACE 열기</a>
      {:else}
        <a class="ghost-btn" href="#support">후원하기</a>
        <button type="button" class="primary-btn" onclick={() => onOpenAuth('login')}>
          로그인 / 회원가입
        </button>
      {/if}
    </div>
  </header>

  <main id="top">
    <section class="hero-section">
      <div class="hero-copy">
        <p class="eyebrow">REAL-SCALE SPACE PLANNING · 2D &amp; 3D</p>
        <h1>
          <span>도면을 실측 공간으로,</span>
          <span>가구 배치는 현실적으로.</span>
        </h1>
        <p class="hero-description">
          LayoutStudio SPACE는 2D 실측 편집과 3D 미리보기를 한 화면에서 제공하는 공간 배치 플래너입니다.
          한국 아파트 표준 평형과 내 도면 실측 보정, 기기 간 클라우드 동기화, 모바일 터치 편집까지 브라우저에서 바로 경험하세요.
        </p>

        <div class="hero-actions">
          {#if user}
            <a class="primary-btn large" href={resolve('/space')}>내 SPACE 열기</a>
          {:else}
            <button type="button" class="primary-btn large" onclick={() => onOpenAuth('login')}>
              SPACE 시작하기
            </button>
          {/if}
          <a class="secondary-btn large" href="#features">기능 살펴보기</a>
        </div>

        <p class="hero-note">
          LayoutStudio SPACE는 로그인 후 이용할 수 있으며, 모든 프로젝트와 도면 이미지가 계정에 안전하게 동기화됩니다.
        </p>
      </div>

      <div class="hero-panel" aria-label="LayoutStudio SPACE 요약">
        <div class="panel-topline">
          <span>LayoutStudio</span>
          <strong>SPACE ENGINE · v2.1</strong>
        </div>

        <div class="mock-floorplan mock-flow" id="mockFloorplan">
          <div class="hero-flow-scene hero-flow-step-1">
            <div class="hero-flow-label"><span>STEP 1</span><strong>아파트 평형 · 도면 보정</strong></div>
            <div class="hero-mini-window upload">
              <div class="hero-file-icon">84㎡</div>
              <div><b>84㎡ 4Bay 판상형 / 도면 업로드</b><small>실측 기준 영역 맞추기</small></div>
            </div>
            <div class="hero-crop-demo"><span></span><i></i><i></i><i></i><i></i></div>
          </div>

          <div class="hero-flow-scene hero-flow-step-2">
            <div class="hero-flow-label"><span>STEP 2</span><strong>한국 주거 가구</strong></div>
            <div class="hero-form-demo">
              <div class="hero-input typing">퀸 침대 · 소파 · 식탁</div>
              <div class="hero-size-row"><span>1500mm</span><span>2000mm</span><span>500mm</span></div>
              <div class="hero-demo-btn">가구 배치</div>
              <em class="hero-cursor">↖</em>
            </div>
          </div>

          <div class="hero-flow-scene hero-flow-step-3">
            <div class="hero-flow-label"><span>STEP 3</span><strong>2D 실측 · 3D 미리보기</strong></div>
            <div class="hero-grid-demo">
              <div class="hero-room living">거실</div>
              <div class="hero-room bed">안방</div>
              <div class="hero-room bath">욕실</div>
              <div class="hero-furniture desk">소파</div>
              <div class="hero-furniture shelf">수납장</div>
              <div class="hero-furniture bed-f">퀸 침대</div>
              <div class="hero-rotate">↻</div>
            </div>
          </div>

          <div class="hero-flow-scene hero-flow-step-4">
            <div class="hero-flow-label"><span>STEP 4</span><strong>클라우드 동기화 · 공유</strong></div>
            <div class="hero-backup-demo">
              <div class="hero-status-line"><b>기기 간 자동 동기화</b><small>PC · 모바일</small></div>
              <div class="hero-demo-btn">읽기 전용 공유 링크</div>
              <div class="hero-check">✓</div>
            </div>
          </div>

          <div class="hero-flow-dots"><span></span><span></span><span></span><span></span></div>
        </div>

        <div class="metric-strip">
          <span>2D 실측 · 3D 미리보기</span>
          <span>한국 아파트 평형</span>
          <span>클라우드 · 모바일 지원</span>
        </div>
      </div>
    </section>

    <section id="features" class="content-section">
      <div class="section-head">
        <p class="eyebrow">Features</p>
        <h2>LayoutStudio SPACE v2 핵심 기능</h2>
      </div>
      <div class="feature-grid">
        {#each LANDING_FEATURES as feature (feature.number)}
          <article class="info-card">
            <span class="card-number">{feature.number}</span>
            <h3>{feature.title}</h3>
            <p>{feature.description}</p>
          </article>
        {/each}
      </div>
    </section>

    <section id="structure" class="content-section split-section">
      <div>
        <p class="eyebrow">Structure</p>
        <h2>개념은 단순하게 유지합니다</h2>
        <p class="section-copy">
          LayoutStudio SPACE는 사용자가 이해하기 쉽도록 저장 단위를 개인 SPACE로 통합하고,
          그 안에서 아파트 평면도·도면 이미지·가구 배치·공유 링크를 직관적으로 관리합니다.
        </p>
      </div>
      <div class="concept-stack">
        {#each LANDING_CONCEPTS as concept (concept.name)}
          <div class="concept-row">
            <strong>{concept.name}</strong>
            <span>{concept.description}</span>
          </div>
        {/each}
      </div>
    </section>

    <section id="how-to-use" class="content-section how-to-use-section">
      <div class="section-head">
        <p class="eyebrow">How to Use</p>
        <h2>이용 방법</h2>
      </div>

      <div role="presentation" onmouseleave={resetDemoStep}>
      <div class="use-step-grid" id="useStepGrid">
        {#each LANDING_STEPS as item (item.step)}
          <button
            type="button"
            class="use-step-card"
            class:is-active={activeDemoStep === item.step}
            data-demo-step={item.step}
            onmouseenter={() => activateDemoStep(item.step)}
            onfocus={() => activateDemoStep(item.step)}
            onclick={() => activateDemoStep(item.step)}
          >
            <span>{item.label}</span>
            <h3>{item.title}</h3>
            <p>{item.description}</p>
          </button>
        {/each}
      </div>

      <div
        class="use-demo-panel"
        class:is-loading={demoLoading}
        id="useDemoPanel"
        data-active-step={activeDemoStep}
        aria-live="polite"
      >
        <div class="use-demo-progress" aria-hidden="true"><span></span></div>

        <div class="use-demo-default">
          <strong class="demo-default-logo"><span>Layout</span>Studio <em>SPACE</em></strong>
          <span class="demo-version-pill">LayoutStudio SPACE · v2.1</span>
          <small class="demo-idle-hint">단계 카드에 마우스를 올리거나 클릭하면 예시 화면이 열립니다.</small>
        </div>

        <div class="use-demo-screen use-demo-step-1">
          <div class="demo-hero-step-one">
            <div class="demo-window-head"><span>Workspace Setup</span><strong>평형 선택 &amp; 실측 보정</strong></div>
            <div class="hero-mini-window upload">
              <div class="hero-file-icon">IMG</div>
              <div><b>84㎡ 평면도 / 내 도면</b><small>기준 영역과 실제 길이 보정</small></div>
            </div>
            <div class="hero-crop-demo"><span></span><i></i><i></i><i></i><i></i></div>
            <div class="demo-mini-fields four">
              <span>59㎡ · 84㎡</span>
              <span>가로 1150cm</span>
              <span>세로 690cm</span>
              <span>실측 스냅</span>
            </div>
          </div>
        </div>

        <div class="use-demo-screen use-demo-step-2">
          <div class="demo-preview-shell">
            <div class="demo-window-head"><span>Furniture Library</span><strong>한국 주거 가구 선택</strong></div>
            <div class="demo-input-line"><b>가구명</b><span class="typing-text">퀸 침대 · 양문형 냉장고</span><i></i></div>
            <div class="demo-input-grid"><span>가로 150cm</span><span>세로 200cm</span><span>높이 50cm</span></div>
            <div class="demo-add-row"><span class="demo-action-pill">도면에 추가</span><em class="demo-cursor">↖</em></div>
            <div class="demo-chip-row"><span>퀸 침대</span><span>4인용 소파</span><span>6인용 식탁</span><span>워시타워</span></div>
          </div>
        </div>

        <div class="use-demo-screen use-demo-step-3">
          <div class="demo-preview-shell">
            <div class="demo-window-head"><span>2D Editor &amp; 3D Preview</span><strong>실측 배치 &amp; 입체 확인</strong></div>
            <div class="demo-plan-mini richer">
              <span class="demo-grid-label">2D ↔ 3D</span>
              <div class="demo-room a">거실</div>
              <div class="demo-room b">안방</div>
              <div class="demo-room c">주방</div>
              <div class="demo-item desk">소파</div>
              <div class="demo-item shelf">수납장</div>
              <div class="demo-item chair">식탁</div>
              <div class="demo-item beditem">침대</div>
              <div class="demo-rotate-ring">↻</div>
            </div>
          </div>
        </div>

        <div class="use-demo-screen use-demo-step-4">
          <div class="demo-preview-shell save-preview">
            <div class="demo-window-head"><span>Cloud Sync &amp; Share</span><strong>동기화 및 공유</strong></div>
            <div class="demo-save-card"><b>계정 클라우드 동기화 완료</b><span>PC · 모바일 즉시 이어보기</span></div>
            <div class="demo-download-button">읽기 전용 공유 링크 생성</div>
            <em class="demo-export-cursor">↖</em>
            <div class="demo-check-burst">✓</div>
            <small>SVG · DXF · PDF · JSON 파일 내보내기도 지원합니다.</small>
          </div>
        </div>
      </div>
      </div>
    </section>

    <section id="roadmap" class="content-section project-track-section">
      <div class="section-head project-track-head">
        <div class="roadmap-title-wrap">
          <p class="eyebrow">Next Step</p>
          <div class="roadmap-title-row">
            <h2>다음 단계</h2>
          </div>
          <div class="history-chain" aria-label="프로젝트 연혁">
            <span><em>5월 2일</em><b>기획</b></span>
            <i></i>
            <span><em>5월 8일</em><b>v0.1 프로토타입</b></span>
            <i></i>
            <span><em>NOW</em><b>LayoutStudio SPACE v2</b></span>
            <i></i>
            <span class="future"><em>...</em></span>
          </div>
        </div>
      </div>

      <div class="roadmap-grid">
        {#each LANDING_ROADMAP as item (item.title)}
          <article class="roadmap-card" class:active={item.active}>
            <span>{item.badge}</span>
            <h3>{item.title}</h3>
            <p>{item.description}</p>
          </article>
        {/each}
      </div>
    </section>

    <section id="creator" class="content-section creator-lab-section">
      <div class="section-head">
        <p class="eyebrow">ONE STUDIO</p>
        <h2>개발자 정보</h2>
      </div>

      <div class="studio-info-stack">
        <article class="creator-card">
          <a
            class="creator-github-btn"
            href="https://github.com/yong6330/LayoutStudio"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="LayoutStudio SPACE GitHub 저장소"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M12 2C6.48 2 2 6.58 2 12.24c0 4.53 2.87 8.37 6.84 9.73.5.1.68-.22.68-.49 0-.24-.01-1.03-.01-1.87-2.78.62-3.37-1.22-3.37-1.22-.46-1.2-1.11-1.52-1.11-1.52-.91-.64.07-.63.07-.63 1 .08 1.53 1.06 1.53 1.06.89 1.57 2.34 1.12 2.91.86.09-.67.35-1.12.63-1.37-2.22-.26-4.55-1.15-4.55-5.12 0-1.13.39-2.06 1.03-2.79-.1-.26-.45-1.31.1-2.72 0 0 .84-.28 2.75 1.07A9.2 9.2 0 0 1 12 6.85c.85 0 1.71.12 2.51.35 1.91-1.35 2.75-1.07 2.75-1.07.55 1.41.2 2.46.1 2.72.64.73 1.03 1.66 1.03 2.79 0 3.98-2.34 4.85-4.57 5.11.36.32.68.95.68 1.92 0 1.38-.01 2.49-.01 2.83 0 .27.18.6.69.49A10.28 10.28 0 0 0 22 12.24C22 6.58 17.52 2 12 2Z"
              />
            </svg>
          </a>

          <div class="creator-profile-row">
            <div class="creator-avatar-photo">
              {#if !avatarFallback}
                <img
                  src={asset('assets/IMG_8847.png')}
                  alt="ONE STUDIO 용석희"
                  onerror={() => (avatarFallback = true)}
                />
              {:else}
                <span>YS</span>
              {/if}
            </div>
            <div class="creator-card-body">
              <p class="creator-kicker">CREATOR</p>
              <h2 class="creator-name-line">
                용석희
                <span class="creator-name-stack">
                  <b>ONE STUDIO</b>
                  <em>YONG Seokhee</em>
                </span>
              </h2>
              <p class="creator-school">
                연세대학교 미래캠퍼스 소프트웨어학부 24학번<br />
                <strong>YONSEI University MIRAE CAMPUS SW '24</strong>
              </p>
            </div>
          </div>

          <p class="creator-message">
            이번 프로젝트는 집 안 가구 배치를 고민하다가 답답함을 느껴 밤새 만들기 시작했습니다.
            누구나 손쉽게 배치를 바꿔보고 2D와 3D로 마음껏 실험하며 자신에게 맞는 공간을 찾아갈 수 있기를 바랍니다.
            ONE STUDIO와 LayoutStudio SPACE의 여정에 함께해 주셔서 감사합니다.
          </p>
        </article>

        <article class="dev-info-card">
          <p class="eyebrow">Development</p>
          <h3>개발 정보</h3>
          <p>
            LayoutStudio SPACE는 ONE STUDIO의 프로젝트입니다. 퍼미시브 오픈소스 엔진 laanlabs/openPlan3D (MIT)를
            코어 2D/3D 엔진으로 통합하고, 한국형 주거 UX와 클라우드 동기화·모바일 편집 환경을 구축했습니다.
          </p>
          <div class="tech-pill-grid" aria-label="개발 정보">
            {#each LANDING_TECH_PILLS as pill (pill.code)}
              <span>
                <i>{pill.code}</i>
                <strong>{pill.label}</strong>
              </span>
            {/each}
          </div>
        </article>

        <div class="studio-contact-support-row">
          <article id="support" class="support-card">
            <p class="eyebrow">Contact</p>
            <h2>문의 &amp; 버그 신고</h2>
            <p class="support-copy">
              협업 문의나 소중한 의견은 모두 감사히 받겠습니다.<br />
              학교 구성원은 학교 메일로, 외부 방문객은 개인 메일로 보내주시면 확인하겠습니다.
            </p>
            <div class="contact-mail-grid">
              <div class="mail-card">
                <span class="mail-icon" aria-hidden="true">✉</span>
                <div>
                  <small>YONSEI</small>
                  <strong>yong6330@yonsei.ac.kr</strong>
                </div>
                <a
                  class="mail-send-icon"
                  href="mailto:yong6330@yonsei.ac.kr?subject=LayoutStudio%20SPACE%20%EB%AC%B8%EC%9D%98%20%EB%B0%8F%20%EB%B2%84%EA%B7%B8%20%EC%8B%A0%EA%B3%A0"
                  aria-label="YONSEI 메일 보내기"
                >
                  ↗
                </a>
              </div>
              <div class="mail-card">
                <span class="mail-icon" aria-hidden="true">✉</span>
                <div>
                  <small>ONE STUDIO</small>
                  <strong>yong6330@onestudio.kr</strong>
                </div>
                <a
                  class="mail-send-icon"
                  href="mailto:yong6330@onestudio.kr?subject=LayoutStudio%20SPACE%20%EB%AC%B8%EC%9D%98%20%EB%B0%8F%20%EB%B2%84%EA%B7%B8%20%EC%8B%A0%EA%B3%A0"
                  aria-label="ONE STUDIO 메일 보내기"
                >
                  ↗
                </a>
              </div>
            </div>
          </article>

          <article class="support-card">
            <p class="eyebrow">Support</p>
            <h2>후원하기</h2>
            <p class="support-copy">
              ONE STUDIO를 본격적으로 확장해 나가고자 합니다.<br />
              여러분의 후원은 개발 및 유지해 나가는 과정에서 큰 힘이 됩니다.
            </p>
            <button
              type="button"
              class="pay-button kakao"
              onclick={() => (donationNotice = !donationNotice)}
            >
              <span class="pay-badge">Pay</span>
              카카오페이로 후원하기
            </button>
            {#if donationNotice}
              <p class="donation-notice" role="status">후원 링크를 준비 중입니다.</p>
            {/if}
          </article>
        </div>

        <article id="join" class="join-card">
          <div>
            <p class="eyebrow">Join Us</p>
            <h2>OS의 여정에 함께 하세요.</h2>
            <p>ONE STUDIO에서는 틀을 깨고 나만의 것을 만드는 과정에 함께할 분을 기다리고 있습니다.</p>
          </div>
          <a
            class="primary-btn large"
            href="mailto:yong6330@onestudio.kr?subject=ONE%20STUDIO%20Join%20Us"
          >
            문의하기
          </a>
        </article>
      </div>
    </section>

    <section class="content-section start-now-section">
      <div class="start-now-card">
        <p class="eyebrow">Start LayoutStudio SPACE</p>
        <h2>자, 이제 시작해볼까요?</h2>
        <p>
          아파트 평형 템플릿이나 내 도면 이미지를 불러오고, 2D 실측 편집과 3D 미리보기로 원하는 가구 배치를 실험해보세요.
        </p>
        {#if user}
          <a class="primary-btn large" href={resolve('/space')}>내 SPACE 열기</a>
        {:else}
          <button type="button" class="primary-btn large" onclick={() => onOpenAuth('login')}>
            SPACE 시작하기
          </button>
        {/if}
      </div>
    </section>
  </main>

  <footer class="landing-footer">
    <div class="footer-identity-block">
      <strong>ONE STUDIO</strong>
      <div>
        <span>LayoutStudio SPACE</span>
        <small>Version v2.1</small>
      </div>
    </div>
    <div class="footer-right-stack">
      <p class="footer-copy">Copyright 2026 ONESTUDIO. All rights reserved.</p>
      <div class="footer-link-row">
        <button type="button" onclick={() => openDocModal('privacy')}>개인정보처리방침</button>
        <button type="button" onclick={() => openDocModal('guide')}>이용 안내</button>
        <button type="button" onclick={() => openDocModal('license')}>오픈소스 라이선스</button>
        <button type="button" onclick={() => openDocModal('creator')}>제작자 정보</button>
        <a href={resolve('/about')}>전체 안내 (/about)</a>
      </div>
    </div>
  </footer>

  {#if activeDoc}
    <div class="doc-modal open">
      <button
        type="button"
        class="doc-modal-backdrop"
        aria-label="문서 모달 닫기"
        onclick={closeDocModal}
      ></button>
      <div class="doc-modal-panel" role="dialog" aria-modal="true" aria-labelledby="docModalTitle">
        <button type="button" class="doc-modal-close" onclick={closeDocModal} aria-label="닫기">×</button>
        <p class="eyebrow">LayoutStudio SPACE</p>
        <h2 id="docModalTitle">{activeDoc.title}</h2>
        <div class="doc-modal-body">
          {#each activeDoc.sections as sec (sec.heading)}
            <h3>{sec.heading}</h3>
            {#each sec.paragraphs as para (para)}
              <p>{para}</p>
            {/each}
          {/each}
          <a class="doc-modal-footer-link" href={resolve('/about')}>이용안내 · 법적 고지 전체 보기 →</a>
        </div>
      </div>
    </div>
  {/if}
</div>
