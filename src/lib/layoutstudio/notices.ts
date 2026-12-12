export type NoticeCategory = '패치 노트' | '이용 안내';

export interface NoticeBlock {
  readonly heading?: string;
  readonly text: string;
  readonly emphasis?: readonly string[];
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
    id: 'v2-1-apt-ai-20261213',
    revision: '1',
    title: '전국 46,000+ 아파트 검색과 AI 2D/3D 도면 자동 변환이 추가됐어요',
    author: 'ONESTUDIO',
    category: '패치 노트',
    publishedAt: '2026-12-13T01:00:00+09:00',
    popup: true,
    blocks: [
      {
        text: '안녕하세요! @USERNAME님의 공간 배치 파트너 LayoutStudio입니다.\n이번 업데이트에서는 전국 46,000+ 아파트 단지 검색, AI 2D/3D 도면 자동 변환, 그리고 단지별 벡터 도면 등록 기능이 추가됐어요.',
        emphasis: ['전국 46,000+ 아파트 단지 검색', 'AI 2D/3D 도면 자동 변환', '단지별 벡터 도면 등록'],
      },
      {
        heading: '전국 46,000+ 아파트 검색으로 우리 집 도면을 바로 찾으세요',
        text: '내 SPACE(/space)에서 아파트 단지명이나 지역명·도로명 주소를 입력하면 자동완성으로 원하는 단지를 바로 찾을 수 있어요. 등록된 단지 도면이나 한국 표준 평형(23㎡~102㎡)을 선택해 즉시 가구 배치를 시작해 보세요.',
        emphasis: ['자동완성', '한국 표준 평형'],
      },
      {
        heading: 'OpenBIM-FloorPlan-AI 기반 2D/3D 도면 자동 변환',
        text: '보유한 도면 사진을 올리면 OpenBIM-FloorPlan-AI 기반 벡터화 엔진이 벽체·방 영역·문·창문을 자동으로 추출해 편집 가능한 2D/3D 프로젝트로 변환합니다. 원본 이미지는 옅은 배경 가이드로 함께 배치되어 세밀한 보정이 편해요.',
        emphasis: ['OpenBIM-FloorPlan-AI', '벽체·방 영역·문·창문'],
      },
      {
        heading: '배경 이미지가 자동 제외되는 안전한 벡터 도면 등록',
        text: '내가 완성한 도면을 아파트 단지 공용 도면이나 커뮤니티 템플릿으로 등록하면 업로드한 배경 사진은 자동으로 제외되고 순수 벡터 구조만 공유됩니다. 개인 도면 원본 사진은 @USERNAME님의 SPACE에만 보관돼요.',
        emphasis: ['배경 사진은 자동으로 제외', '순수 벡터 구조'],
      },
    ],
  },
  {
    id: 'welcome-20261213',
    revision: '1',
    title: 'LayoutStudio에 오신 것을 환영합니다.',
    author: 'ONESTUDIO',
    category: '패치 노트',
    publishedAt: '2026-12-13T00:00:00+09:00',
    popup: true,
    blocks: [
      {
        text: '안녕하세요! @USERNAME님, LayoutStudio에 오신 것을 환영합니다.\n도면 실측 보정부터 2D 가구 배치, 3D 시뮬레이션, 기기 간 클라우드 동기화까지 한곳에서 이어갈 수 있도록 준비했어요.',
        emphasis: ['LayoutStudio'],
      },
      {
        heading: '1. 내 SPACE에서 모든 도면을 관리하세요',
        text: 'SPACE(/space)는 @USERNAME님의 개인 작업 공간입니다. 아파트 단지 검색, 한국 주거 표준 평형 템플릿, 내 도면 이미지 실측 맞추기, v0.1 JSON 가져오기까지 모든 작업이 계정에 자동 동기화됩니다.',
        emphasis: ['SPACE', '자동 동기화'],
      },
      {
        heading: '2. 2D 실측 편집 ↔ 3D 미리보기를 자유롭게 오가세요',
        text: '2D 편집 화면에서 한국 주거 규격 가구(침대·소파·식탁·냉장고·워시타워 등)를 mm/cm 단위로 배치하고, 3D 미리보기로 전환(Tab)해 공간감과 동선을 즉시 확인할 수 있어요.',
        emphasis: ['2D 편집 화면', '3D 미리보기'],
      },
      {
        heading: '3. 모바일·태블릿 터치 조작과 읽기 전용 공유',
        text: '모바일 화면에서는 두 손가락 핀치 줌·이동, 하단 가구 추가 시트, 선택 가구 90° 회전과 W×D×H 치수 편집을 지원합니다. 완성이 끝나면 읽기 전용 공유 링크로 가족·파트너에게 간편하게 전달해 보세요.',
        emphasis: ['두 손가락 핀치 줌', '90° 회전', '읽기 전용 공유 링크'],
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
        text: '사용 중 오류가 발생하거나 기능 제안이 있다면 yong6330@onestudio.kr 로 사용 중인 기기와 화면 설명을 함께 보내주세요. 확인 후 빠르게 개선하겠습니다.',
        emphasis: ['yong6330@onestudio.kr'],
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
