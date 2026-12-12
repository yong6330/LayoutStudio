export type NoticeCategory = '패치 노트' | '이용 안내';

export interface NoticeBlock {
  readonly heading?: string;
  readonly text: string;
  readonly emphasis?: readonly string[];
  readonly image?: string;
  readonly caption?: string;
  readonly kind?: 'screenshot' | 'mobile';
}

export interface NoticeArticle {
  readonly id: string;
  readonly revision: string;
  readonly title: string;
  readonly author: 'ONESTUDIO';
  readonly category: NoticeCategory;
  readonly publishedAt: string;
  readonly popup: boolean;
  readonly blocks: readonly NoticeBlock[];
}

export interface NoticeTextSegment {
  readonly text: string;
  readonly emphasized: boolean;
}

/**
 * Structured LayoutStudio announcements ordered newest-first.
 * Popup queue delivery sorts `popup: true` entries oldest-first so users read
 * foundational guides before recent release notes.
 */
export const LAYOUTSTUDIO_NOTICES: readonly NoticeArticle[] = [
  {
    id: 'major-update-v2-20261213',
    revision: '1',
    title: 'LayoutStudio v2 대규모 업데이트 안내 — 서버 전환부터 아파트 검색·3D·AI 도면 변환까지',
    author: 'ONESTUDIO',
    category: '패치 노트',
    publishedAt: '2026-12-13T03:00:00+09:00',
    popup: true,
    blocks: [
      {
        text: '안녕하세요! @USERNAME님, LayoutStudio가 v0.1 정적 프로토타입에서 완전히 새롭게 태어났습니다.\n브라우저 하나에만 머물던 작업 방식을 넘어, 언제 어디서나 이어서 설계하고 공유할 수 있는 풀스택 서버 기반 2D/3D 주거 공간 플래너로 전면 개편되었어요.',
        emphasis: [
          '@USERNAME님',
          'LayoutStudio',
          '풀스택 서버 기반 2D/3D 주거 공간 플래너',
        ],
      },
      {
        heading: '1. 정적 웹앱에서 풀스택 서버·기기 간 동기화로 전환',
        text: '기존 GitHub Pages + LocalStorage 정적 구조에서 Node.js + SQLite(WAL) + Cloudflare Tunnel(layoutstudio.onestudio.kr) 서버 환경으로 전환했습니다.\n스마트폰·태블릿·PC 어디서든 동일한 계정으로 도면을 이어서 편집할 수 있고, 예전 v0.1 JSON 내보내기 파일도 그대로 가져와 변환할 수 있어요. 랜딩 페이지 역시 핵심 흐름 안내와 ONESTUDIO 공식 로고 푸터로 새롭게 정비했습니다.',
        emphasis: [
          'Node.js + SQLite(WAL)',
          '기기 간 동기화',
          'v0.1 JSON',
          'ONESTUDIO 공식 로고 푸터',
        ],
        image: '/assets/support/v2-landing.jpg',
        caption: '새롭게 정비된 LayoutStudio v2 랜딩 페이지와 시작 안내',
        kind: 'screenshot',
      },
      {
        heading: '2. 전용 로그인·회원가입과 나만의 워크스페이스(SPACE)',
        text: '이메일(아이디)·닉네임·비밀번호를 분리해 가입하고 이용약관·개인정보처리방침 필수 동의를 확인하는 전용 로그인(/login)과 회원가입(/signup) 화면이 추가됐습니다.\n로그인한 사용자만 접근할 수 있는 개인 SPACE 워크스페이스(/space)에서 모든 프로젝트와 업로드 도면을 관리하며, 다른 기기에서 동시에 수정한 경우에도 버전 충돌 복구 창을 통해 작업을 안전하게 지킬 수 있어요.',
        emphasis: [
          '전용 로그인(/login)',
          '회원가입(/signup)',
          '개인 SPACE 워크스페이스(/space)',
          '버전 충돌 복구',
        ],
        image: '/assets/support/v2-login.jpg',
        caption: '서비스 핵심 기능을 한눈에 보여주는 전용 로그인 화면',
        kind: 'screenshot',
      },
      {
        heading: '3. 전국 46,000+ 아파트 이름 검색 & 단지별 도면 축적',
        text: '한국부동산원 공식 2026 공공데이터 기반 전국 46,383개 아파트 단지 자동완성 검색이 추가됐습니다.\n우리 집 아파트 단지명을 검색하면 평형별 한국 표준 도면 8종(23㎡~102㎡)과 바로 매칭되며, 직접 다듬은 도면을 아파트 단지 공용 도면으로 등록할 때는 업로드한 배경 사진이 자동 제거되고 순수 벡터 구조만 공유됩니다.',
        emphasis: [
          '46,383개 아파트 단지 자동완성 검색',
          '한국 표준 도면 8종(23㎡~102㎡)',
          '순수 벡터 구조',
        ],
        image: '/assets/support/v2-space-apartments.jpg',
        caption: 'SPACE 아파트 검색에서 단지를 고르고 평형·AI 도면 변환을 시작하는 화면',
        kind: 'screenshot',
      },
      {
        heading: '4. 도면 사진 한 장으로 AI 자동 2D/3D 변환',
        text: '가지고 있는 평면도 사진(PNG/JPEG/WebP)을 올리면 OpenBIM-FloorPlan-AI 기반 딥러닝 벡터화 엔진이 벽·문·창문·방 영역을 자동으로 추출합니다.\n추출된 벡터 도면 아래에 반투명 원본 이미지가 잠금 가이드로 함께 배치되어 바로 2D/3D로 확인하고 치수를 정밀하게 보정할 수 있어요.',
        emphasis: ['OpenBIM-FloorPlan-AI', '벽·문·창문·방 영역', '반투명 원본 이미지'],
      },
      {
        heading: '5. 2D 실측 편집 + 한국 주거 가구 22종 + 링크 공유',
        text: 'openPlan3D 엔진 기반의 정밀 mm/cm 단위 벽·문·창문 편집과 자동 방 면적 계산을 지원합니다. 싱글~킹 침대, 양문형·키친핏 냉장고, 워시타워, 8자 붙박이장 등 한국 주거 규격 가구·가전 22종 프리셋을 배치하고, 상단 공유 바로 읽기 전용 공유 링크(/share) 발급이나 내 SPACE 복제도 손쉽게 진행해 보세요.',
        emphasis: ['openPlan3D', '한국 주거 규격 가구·가전 22종', '읽기 전용 공유 링크(/share)'],
        image: '/assets/support/v2-editor-2d.jpg',
        caption: '84㎡ 4Bay 판상형 2D 편집 화면과 한국 주거 가구 프리셋·클라우드 공유 바',
        kind: 'screenshot',
      },
      {
        heading: '6. 버튼 한 번으로 3D 공간 미리보기',
        text: '상단 바의 3D 전환 버튼(또는 Tab 키)을 누르면 2D 도면과 가구 배치가 실시간 Three.js 3D 뷰어로 전환됩니다.\n벽체, 문·창문, 방 바닥과 가구 배치를 인형의집 시점과 1인칭 시점으로 오가며 채광과 동선, 가구 간 간격을 입체적으로 확인해 보세요.',
        emphasis: ['실시간 Three.js 3D 뷰어', '인형의집 시점', '1인칭 시점'],
        image: '/assets/support/v2-editor-3d.jpg',
        caption: '2D 배치와 실시간으로 연동되는 3D 공간 미리보기 화면',
        kind: 'screenshot',
      },
      {
        heading: '7. 스마트폰·태블릿 터치 UX 최적화',
        text: '768px 미만 모바일·태블릿 화면에서는 하단 액션 바, 한국 추천·전체 검색 가구 바텀시트, 선택 가구 90° 회전·치수(W×D×H) 수정·복제·삭제 플로팅 바가 제공됩니다.\n두 손가락 핀치 줌과 팬 제스처도 지원해 휴대폰에서도 편리하게 배치를 수정할 수 있어요.',
        emphasis: ['하단 액션 바', '가구 바텀시트', '90° 회전·치수(W×D×H) 수정', '핀치 줌'],
        image: '/assets/support/v2-mobile-editor.jpg',
        caption: '모바일(390×844) 환경에 맞춘 하단 액션 바 및 선택 가구 플로팅 편집 바',
        kind: 'mobile',
      },
      {
        heading: '8. 고객지원·공지사항 허브 및 2026 최신 약관·개인정보처리방침',
        text: '공지 검색·분류와 계정별 공지 팝업 큐를 제공하는 고객지원 허브(/support)를 열었습니다. 또한 2025.4.21 개인정보 처리방침 작성지침과 2026 개정 개인정보보호법(전송요구권 등)을 반영해 개인정보처리방침(/privacy) 6카드 라벨링 요약과 이용약관(/terms)·전체 안내(/about)를 정비했으며, 모든 문의 이메일을 admin@onestudio.kr 로 통일했습니다.',
        emphasis: [
          '고객지원 허브(/support)',
          '6카드 라벨링 요약',
          'admin@onestudio.kr',
        ],
        image: '/assets/support/v2-privacy-labeling.jpg',
        caption: '개인정보처리방침(/privacy) 6카드 라벨링 요약과 문의처 admin@onestudio.kr',
        kind: 'screenshot',
      },
    ],
  },
  {
    id: 'install-guide-20261213',
    revision: '1',
    title: '홈 화면에 LayoutStudio 추가하기 (iPhone · Android · PC)',
    author: 'ONESTUDIO',
    category: '이용 안내',
    publishedAt: '2026-12-12T12:00:00+09:00',
    popup: false,
    blocks: [
      {
        text: '안녕하세요! @USERNAME님의 공간 배치 파트너 LayoutStudio입니다.\n자주 쓰는 기기의 홈 화면이나 바탕화면에 바로가기를 추가하면 주소 입력 없이 빠르게 내 SPACE를 열 수 있어요.',
      },
      {
        heading: 'iPhone · iPad (Safari / Chrome)',
        text: 'Safari 또는 Chrome에서 LayoutStudio를 연 뒤 공유 버튼 → 홈 화면에 추가 → 추가를 누르세요. 홈 화면 아이콘으로 열면 넓은 화면에서 도면 배치에 집중할 수 있습니다.',
        emphasis: ['공유 버튼 → 홈 화면에 추가'],
      },
      {
        heading: 'Android 휴대전화 · 태블릿 (Chrome)',
        text: 'Chrome 오른쪽 위 메뉴(⋮)에서 앱 설치 또는 홈 화면에 추가를 선택하세요. 바탕화면에 생성된 아이콘으로 SPACE와 2D/3D 편집기에 바로 진입할 수 있어요.',
        emphasis: ['앱 설치 또는 홈 화면에 추가'],
      },
      {
        heading: 'PC (Chrome · Edge · Safari)',
        text: 'Chrome·Edge 주소창 오른쪽의 설치 또는 바로가기 만들기 메뉴를 사용하거나, macOS Safari의 파일 → Dock에 추가를 이용하면 데스크톱 앱처럼 실행할 수 있습니다.',
        emphasis: ['바로가기 만들기', 'Dock에 추가'],
      },
      {
        heading: '고객지원 및 버그 제보',
        text: '사용 중 오류가 발생하거나 기능 제안이 있다면 admin@onestudio.kr 로 사용 중인 기기와 화면 설명을 함께 보내주세요. 확인 후 빠르게 개선하겠습니다.',
        emphasis: ['admin@onestudio.kr'],
      },
    ],
  },
];

/** Replace `@USERNAME` placeholders with the active user's nickname (or generic fallback). */
export function personalizeNoticeText(text: string, nickname?: string | null): string {
  const displayName = nickname?.trim() || '회원';
  return text.replaceAll('@USERNAME', displayName);
}

/**
 * Split a notice paragraph into XSS-safe lines and emphasized segments
 * matching the LearnStudio `emphasis` highlighting convention.
 */
export function splitNoticeParagraphLines(
  text: string,
  nickname?: string | null,
  emphasis: readonly string[] = []
): NoticeTextSegment[][] {
  const personalized = personalizeNoticeText(text, nickname);
  const phrases = [...new Set(emphasis.filter((item) => item.length > 0))].sort(
    (a, b) => b.length - a.length
  );

  return personalized.split('\n').map((line) => {
    if (!phrases.length || !line) {
      return [{ text: line, emphasized: false }];
    }

    const segments: NoticeTextSegment[] = [];
    let cursor = 0;
    while (cursor < line.length) {
      let bestIndex = -1;
      let bestPhrase = '';
      for (const phrase of phrases) {
        const idx = line.indexOf(phrase, cursor);
        if (idx !== -1 && (bestIndex === -1 || idx < bestIndex)) {
          bestIndex = idx;
          bestPhrase = phrase;
        }
      }

      if (bestIndex === -1) {
        segments.push({ text: line.slice(cursor), emphasized: false });
        break;
      }

      if (bestIndex > cursor) {
        segments.push({ text: line.slice(cursor, bestIndex), emphasized: false });
      }
      segments.push({ text: bestPhrase, emphasized: true });
      cursor = bestIndex + bestPhrase.length;
    }

    return segments;
  });
}

/** Format an ISO notice timestamp in Asia/Seoul timezone (`2026.12.13` or `2026년 12월 13일 01:00`). */
export function formatNoticeDate(value: string, compact = false): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value])
  );
  return compact
    ? `${parts.year}.${parts.month}.${parts.day}`
    : `${parts.year}년 ${parts.month}월 ${parts.day}일 ${parts.hour}:${parts.minute}`;
}
