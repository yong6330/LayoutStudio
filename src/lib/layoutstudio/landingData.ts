export interface LandingFeatureItem {
  number: string;
  title: string;
  description: string;
}

export interface LandingConceptItem {
  name: string;
  description: string;
}

export interface LandingStepItem {
  step: '1' | '2' | '3' | '4';
  label: string;
  title: string;
  description: string;
}

export interface LandingRoadmapItem {
  badge: string;
  title: string;
  description: string;
  active?: boolean;
}

export interface LandingTechPill {
  code: string;
  label: string;
}

export const LANDING_FEATURES: readonly LandingFeatureItem[] = [
  {
    number: '01',
    title: '2D 실측 편집 + 3D 미리보기',
    description:
      '도면 기준 영역을 실제 치수(mm/cm)에 맞춰 보정하고, 2D 평면 배치 결과를 실시간 3D 시점으로 바로 확인합니다.',
  },
  {
    number: '02',
    title: '아파트 이름 검색·한국 평형',
    description:
      '23㎡ 원룸부터 59㎡·84㎡·102㎡까지 한국 주거 표준 평형 템플릿과 아파트 평면도 워크플로를 즉시 시작할 수 있습니다.',
  },
  {
    number: '03',
    title: '기기 간 클라우드 동기화',
    description:
      '계정에 로그인하면 작업 중인 도면과 업로드한 배경 이미지가 안전하게 동기화되어 여러 기기에서 이어서 편집합니다.',
  },
  {
    number: '04',
    title: '모바일 지원 & 링크 공유',
    description:
      '모바일 터치 UI(하단 시트·핀치 줌)를 지원하며, 읽기 전용 공유 링크와 배경 제외 벡터 템플릿 공개를 제공합니다.',
  },
];

export const LANDING_CONCEPTS: readonly LandingConceptItem[] = [
  {
    name: 'SPACE',
    description: '집, 방, 사무실 프로젝트를 모아 관리하고 기기 간 동기화하는 개인 작업 공간',
  },
  {
    name: 'Floorplan',
    description: '실측 축척이 맞춰진 도면 이미지와 벽·문·창문·방으로 구성된 2D/3D 평면',
  },
  {
    name: 'Furniture Library',
    description: '한국 주거 표준 가구 규격과 3D 모델이 포함된 가구 카탈로그',
  },
  {
    name: 'Share & Export',
    description: '읽기 전용 공유 링크, 배경 제외 벡터 템플릿 공개, JSON·SVG·DXF·PDF 내보내기',
  },
];

export const LANDING_STEPS: readonly LandingStepItem[] = [
  {
    step: '1',
    label: 'Step 1',
    title: 'SPACE 입장 & 도면 준비',
    description: '한국 아파트 평형 템플릿을 고르거나 도면 이미지를 올려 실측 기준 영역을 맞춥니다.',
  },
  {
    step: '2',
    label: 'Step 2',
    title: '한국 주거 가구 선택',
    description: '한국 주거 추천 가구와 전체 3D 카탈로그에서 실제 규격의 가구를 고릅니다.',
  },
  {
    step: '3',
    label: 'Step 3',
    title: '2D 실측 배치 + 3D 미리보기',
    description: '2D 도면 위에서 위치·크기·회전을 조정하고 3D 시점으로 동선과 배치감을 확인합니다.',
  },
  {
    step: '4',
    label: 'Step 4',
    title: '클라우드 동기화 & 공유',
    description: '계정에 자동 저장되어 PC와 모바일에서 이어서 작업하고, 공유 링크로 전달합니다.',
  },
];

export const LANDING_ROADMAP: readonly LandingRoadmapItem[] = [
  {
    badge: 'NOW',
    title: 'LayoutStudio v2',
    description:
      '2D 실측 편집 + 3D 미리보기, 한국 아파트 평형 템플릿, 계정 클라우드 동기화, 모바일 터치 편집과 공유 링크를 제공합니다.',
    active: true,
  },
  {
    badge: 'SEARCH',
    title: '아파트 이름 검색',
    description:
      '전국 주요 아파트 단지명과 평형으로 벡터 평면도를 즉시 찾아 바로 가구 배치를 시작할 수 있도록 확장합니다.',
  },
  {
    badge: 'AI',
    title: '도면 자동 벡터화',
    description:
      '업로드한 평면도 이미지에서 벽체와 문·창문, 방 구조를 자동으로 인식해 편집 가능한 2D/3D 프로젝트로 변환합니다.',
  },
  {
    badge: 'MULTI',
    title: '공동 작업과 복구 지점',
    description:
      '사용자 초대, 권한 설정, 작업 히스토리와 충돌 복구를 넘어 실시간 공동 편집 흐름을 확장합니다.',
  },
  {
    badge: 'CATALOG',
    title: '실제 판매 가구 검색',
    description:
      '브랜드와 모델명을 기반으로 실제 판매 중인 가구 치수와 3D 모델을 보관함에 바로 추가하는 기능을 확장합니다.',
  },
  {
    badge: 'SCAN',
    title: '모바일 공간 스캔',
    description:
      '모바일 RoomPlan 스캔 데이터 연동으로 실제 방 치수를 측정해 도면 구성의 출발점으로 연결합니다.',
  },
];

export const LANDING_TECH_PILLS: readonly LandingTechPill[] = [
  { code: 'SK', label: 'SvelteKit / TypeScript' },
  { code: '3D', label: '2D Canvas + Three.js' },
  { code: 'OP', label: 'openPlan3D (MIT)' },
  { code: 'DB', label: 'SQLite Cloud Sync' },
  { code: 'UX', label: 'Mobile Touch UX' },
];
