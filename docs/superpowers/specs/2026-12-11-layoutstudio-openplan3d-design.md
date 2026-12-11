# LayoutStudio SPACE v2 설계 문서 (`openPlan3D` 기반 고도화)

- **작성일**: 2026-12-11
- **서비스명 / 저장소명**: **LayoutStudio** (`https://github.com/yong6330/LayoutStudio` — 기존 `Layoutstudio`에서 리네임 통일)
- **로컬 경로**: `/Users/yongmacbookpro/Documents/ONESTUDIO/Layoutstudio`
- **도메인**: `onestudio.kr` (Cloudflare Tunnel 연결, 기본 서브도메인 제안: `layout.onestudio.kr`)
- **규모 분류**: 프로젝트 (Full Design)
- **설계 원칙**: Superpowers + Ponytail (검증된 오픈소스 엔진의 기존 확장 지점을 최대한 활용하고, 직접 작성하는 코드는 최소한으로 유지)

---

## 1. 의도와 배경 (Intent & Why)

현재 `v0.1.0-alpha`는 순수 정적 웹앱(단일 4,126줄 `src/app.js`, Fabric.js 2D, LocalStorage)으로 동작해 도면 보정·기본 2D 배치 흐름 검증까지만 가능하다.

사용자가 원하는 핵심 경험은 다음과 같다.
1. **아파트(평형) 선택 → 가구 선택 → 물건 배치**까지 한 흐름으로 매끄럽게 이어질 것.
2. **스마트폰, 태블릿, PC 어느 기기에서 접속하든** 편하게 배치하고 작업을 이어갈 수 있을 것.
3. **2D 실측 편집 + 3D 미리보기 전환**을 지원할 것.
4. Tailscale로 연결된 Windows PC(`onestudio`, `100.112.69.94`)의 `D:` 드라이브에 셀프호스팅하고, 보유 도메인 **`onestudio.kr`**에 **Cloudflare Tunnel**로 연결해 실제 HTTPS 서비스로 운영할 것.
5. 서비스명과 GitHub 저장소명을 모두 **`LayoutStudio`**로 통일할 것.

---

## 2. 목표, 비목표, 안티골 (Goals, Non-Goals, Anti-Goals)

### 목표 (Goals)
- **오픈소스 기반 2D/3D 엔진 확보**: MIT 라이선스의 `laanlabs/openPlan3D`를 베이스로 통합해 2D 실측 편집(벽·문·창문·방 자동 인식·도면 배경 깔기)과 3D 미리보기(인형의집/1인칭)를 즉시 확보한다.
- **마찰 없는 시작 경험(`/`)**: 도메인 접속 즉시 **아파트/공간 선택 화면**이 열린다. ① 한국 대표 평형 실측 템플릿(59㎡·84㎡ 등 8~10종) ② 내 프로젝트 목록(기기 간 동기화) ③ 공유된 벡터 도면 템플릿 ④ 내 도면 이미지 업로드로 바로 시작할 수 있다.
- **한국 주거형 가구·가전 선택 UX**: 내장 카탈로그(`ko.json` 포함) 위에 한국 주거 환경에서 자주 쓰는 가구·가전 실측 프리셋(S/SS/Q/K 침대, 양문형/키친핏 냉장고, 워시타워, 한국형 책상/소파/옷장 등)을 큐레이션해 빠르게 검색·배치할 수 있다.
- **어느 기기에서나 편한 반응형 UX**: 스마트폰(`< 768px`)에서는 **템플릿/프로젝트 선택 → 가구 선택·배치·회전·크기 조정 → 3D 미리보기**를 1급 터치 UX로 최적화한다.
- **기기 간 작업 이어하기 (셀프호스팅 백엔드)**: `onestudio` PC `D:\LayoutStudio`의 단일 Node 서버 + SQLite DB에 프로젝트를 저장해, PC·태블릿·폰 어디서든 이어서 편집하고 공유 링크(보기 + 내 프로젝트로 복제)를 보낼 수 있다.
- **기존 자산·라이선스 보존**:
  - 기존 `v0.1.0-alpha` JSON 내보내기 파일을 가져와 새 프로젝트로 여는 변환기 제공.
  - `laanlabs/openPlan3D`의 MIT 저작권 및 라이선스 고지를 `THIRD_PARTY_NOTICES.md`와 UI 오픈소스 안내에 보존.
  - 기존 `index.html`의 ONE STUDIO 소개·개인정보처리방침·이용 안내·제작자 정보는 하단 모달 및 `/about`으로 통합 유지.

### 비목표 (Non-Goals — v2 MVP에서 하지 않음)
- 네이버 부동산·오늘의집 등 민간 플랫폼의 전국 아파트 평면도 크롤링/스크래핑.
- 국토교통부 공공데이터포털(`data.go.kr`) 아파트 API 연동 (자유 텍스트 검색 미지원·면적 구간 제약으로 v2 MVP에서는 제외, 필요 시 후속 단계로 분리).
- 불특정 다수 공개 서비스용 복잡한 이메일 인증·OAuth·결제·소셜 피드·실시간 다중 커서(CRDT).
- 스마트폰(`< 768px`)에서의 풀 CAD 벽/문/창문 신규 드로잉 및 정밀 2포인트 도면 스케일 보정(PC/태블릿 중심 유지).
- 오프라인 퍼스트 백그라운드 동기화 큐(온라인 우선 + IndexedDB 임시 복구로 제한).
- `openPlan3D` 내부의 AI 렌더러·Firebase·MCP 에이전트 브릿지 확장(불필요한 외부 연동 UI는 기본 숨김).

### 안티골 (Anti-Goals — 기술적으로 동작해도 실패로 간주)
- **모바일에서 못 쓰는 데스크톱 전용 CAD**: 스마트폰에서 고정 사이드바가 캔버스를 가리거나, 마우스 호버/우클릭 없이 가구 회전·삭제·크기 수정이 불가능한 상태.
- **과도한 인프라 복잡도**: 별도 PostgreSQL/Redis/Nginx 등을 강요해 `onestudio` Windows PC 관리가 무거워지는 구조.
- **저작권·라이선스 위반**: GPL 코드 혼입, 원본 MIT 고지 누락, 업로드된 민간 평면도 이미지의 무단 공개 재배포.
- **업스트림 유지보수 불가 수준의 난도질**: `openPlan3D` 코어 렌더링/지오메트리 로직을 불필요하게 개조해 회귀 버그를 양산하는 것.

---

## 3. 제약 조건 (Constraints)

- **라이선스**: 허용적 라이선스(MIT, Apache-2.0, ISC)만 사용한다. `laanlabs/openPlan3D`의 MIT `LICENSE` 및 저작권 고지를 유지한다.
- **호스팅 환경**:
  - 호스트: Tailscale 노드 `onestudio` (`100.112.69.94`, Windows).
  - 저장 경로: `D:\LayoutStudio` (앱) 및 `D:\LayoutStudio\data` (SQLite DB, 업로드 도면 이미지).
  - 도메인 & 터널: Cloudflare 도메인 **`onestudio.kr`** + `cloudflared` 터널 (`ORIGIN` 환경변수로 호스트명 제어, 기본 제안 `https://layout.onestudio.kr`).
  - 무중단 운영: Windows 재부팅/로그아웃 후에도 앱과 `cloudflared`가 자동 복구되도록 자동 실행 구성(기존 `cloudflared` 서비스가 이미 실행 중인 경우 ingress 규칙 추가 방식 지원).
- **브랜딩 & 저장소**:
  - GitHub 저장소 `yong6330/Layoutstudio` → **`yong6330/LayoutStudio`**로 이름 변경(서비스명·UI·문서 모두 `LayoutStudio`로 통일).
  - 기존 `v0.1.0-alpha` 정적 코드는 Git 태그 `v0.1.0-alpha`로 보존한 뒤 `main`에 v2를 구축한다.

---

## 4. 검토한 접근 방식 (Approaches)

| 방안 | 개요 | 트레이드오프 |
| --- | --- | --- |
| **방안 1. `laanlabs/openPlan3D` 포크 + 확장 (선택)** | MIT, SvelteKit + Three.js + `@sveltejs/adapter-node` 기반. 도면 배경 깔기, 벽/문/창문, 자동 방 감지, 2D↔3D, `ko` i18n, `DataStore` 인터페이스, 템플릿/카탈로그 구조를 그대로 활용하고 서버 SQLite·한국 아파트 선택기·모바일 터치 UI만 확장. | React가 아닌 SvelteKit 스택. 대신 기본 에디터 완성도와 확장 지점(`DataStore`, `houseTemplates`, `ko.json`, `adapter-node`)이 가장 잘 맞고 직접 짤 코드가 가장 적음. |
| **방안 2. `charmlinn/blueprint3d-modern` 포크 + 확장** | MIT, Next.js 15 + TS + Three.js. React 스택은 친숙하나 도면 배경 트레이싱·문/창문·가구 모델·내보내기 완성도가 `openPlan3D`보다 낮음. | React 유지 장점이 있으나 직접 구현·보강할 에디터 기능이 훨씬 많음. |
| **방안 3. 기존 Layoutstudio React+Vite 재작성 + 경량 3D 추가** | 2D 로직을 직접 옮기고 Three.js 3D 뷰어만 추가. | 모바일 UI 자유도는 높으나 벽/문/창문·방 인식·3D 절개 등 핵심 CAD 기능을 전부 직접 구현해야 해 오픈소스 활용 이점이 사라짐. |

*(참고: `pascalorg/editor`는 WebGPU/BIM 중심 대형 모노레포라 모바일 2D 실측 편집 및 경량 셀프호스팅 목적과 맞지 않아 후보에서 제외.)*

**선택 및 이유**: 사용자가 **방안 1 (`laanlabs/openPlan3D` 기반)**을 선택했다. 이미 `@sveltejs/adapter-node`, 한국어 i18n(`ko.ts`, `furniture/ko.json`), `DataStore` 추상화, `houseTemplates.ts`, `BackgroundFitBar.svelte`가 내장되어 있어 최소한의 추가 코드로 가장 높은 품질을 얻을 수 있다.

---

## 5. 확정된 제품 및 아키텍처 설계

*(사용자 확정 사항과 에이전트 결정(Call)을 명시적으로 구분한다.)*

### 5.1 핵심 사용자 흐름 (사용자 확정)
1. **루트(`/`) 진입 — 아파트/공간 선택 화면**
   - 마케팅 랜딩을 거치지 않고 바로 작업 시작 화면을 연다. (기존 ONE STUDIO 소개·개인정보처리방침·이용 안내·라이선스·제작자 정보는 하단 푸터 모달 및 `/about`으로 제공.)
   - **대표 평형으로 바로 시작**: 한국 주거 표준 평형 실측 템플릿 8~10종(원룸 23㎡, 투룸/오피스텔 40㎡, 59㎡ 3Bay 판상형, 59㎡ 타워형, 84㎡ 4Bay 판상형, 84㎡ 타워형 등).
   - **내 프로젝트 목록**: 로그인한 사용자의 서버 저장 프로젝트(썸네일, 수정일, 이어서 열기/복제/삭제).
   - **공유 도면 템플릿**: 사용자가 공개 공유한 벡터 도면 템플릿 선택 후 내 프로젝트로 복제 시작.
   - **내 도면 이미지로 시작**: 도면 사진/이미지 업로드 → 실측 크기 보정(`BackgroundFitBar`) → 가구 배치.
   - **기존 Layoutstudio v0.1 JSON 가져오기**: v0.1 JSON 파일을 열면 참조 도면·실측 크기·배치 가구를 `openPlan3D` 프로젝트 포맷으로 변환해 연다.
2. **2D 실측 편집 (기본 작업 모드)**
   - 기본 로케일 `ko`, 기본 단위 `mm`/`cm`(미터법).
   - 한국 주거형 가구·가전 프리셋(S/SS/Q/K 침대, 냉장고, 워시타워, 책상, 소파, 옷장 등)을 상단/추천 탭으로 배치해 탭(모바일) 또는 드래그(PC)로 즉시 배치.
   - 선택된 가구는 인라인 퀵 액션(90° 회전, 복제, 삭제, W×D×H 실측 수치 수정)으로 조작.
3. **3D 미리보기 전환**
   - 단일 토글로 `2D 편집 ↔ 3D 보기` 즉시 전환.
   - 3D에서는 터치 드래그(회전)·핀치(줌)로 공간감과 동선을 확인하고, 정밀 배치는 2D로 복귀.
4. **스마트폰(`< 768px`) 편집 범위 (사용자 확정)**
   - **1급 지원**: 아파트/템플릿 선택, 내 프로젝트 열기, 가구 검색·배치·이동·90° 회전·치수 수정·삭제·실행취소, 2D↔3D 전환, 저장·공유.
   - **PC/태블릿 중심**: 벽/문/창문 신규 드로잉과 정밀 2포인트 도면 스케일 보정은 데스크톱/태블릿 중심으로 두고, 폰에서는 기본 기능만 노출해 `openPlan3D` 코어 캔버스 수정 폭을 최소화한다.

### 5.2 시스템 아키텍처 (단일 프로세스 셀프호스팅)

```text
[Phone / Tablet / Desktop Browser]
               │ HTTPS (https://layout.onestudio.kr — onestudio.kr 하위)
     [Cloudflare Tunnel (cloudflared)]
               │ http://127.0.0.1:3000 (PORT 환경변수로 조정 가능)
┌──────────────┴─────────────────────────────────────┐
│  onestudio Windows PC (D:\LayoutStudio)            │
│                                                    │
│  SvelteKit Node Server (@sveltejs/adapter-node)    │
│  ├─ Routes:                                        │
│  │   /            아파트·템플릿·내 프로젝트 시작 화면  │
│  │   /editor      2D/3D 편집기 (?id=<projectId>)    │
│  │   /share/:tok  공유 링크 (보기 + 내 프로젝트로 복제) │
│  │   /about       ONE STUDIO 소개·약관·오픈소스 안내 │
│  ├─ API Routes (/api/layoutstudio/...):            │
│  │   /auth/*      경량 계정 로그인/가입/로그아웃/세션 │
│  │   /projects/*  프로젝트 CRUD, 썸네일, 버전 충돌 체크│
│  │   /shares/*    공유 토큰 생성/조회/복제           │
│  │   /templates/* 표준 평형 + 벡터 공유 템플릿 CRUD  │
│  │   /uploads/*   도면 배경 이미지 저장/인증 서빙     │
│  │   /health      헬스체크 (DB 연결·디스크 상태)     │
│  └─ Storage (D:\LayoutStudio\data\):               │
│      ├─ layoutstudio.db (SQLite, WAL 모드)          │
│      └─ uploads/ (UUID 파일명, 용량·MIME 검증)       │
└────────────────────────────────────────────────────┘
```

### 5.3 접근 권한, 공유, 데이터 및 운영 정책

1. **공개 범위 & 계정 모델 (사용자 확정 — 개인/지인/소규모 운영)**
   - **인증**: 닉네임(또는 아이디) + 비밀번호(`scrypt` 솔트 해시) 기반 HttpOnly/SameSite 쿠키 세션. 소규모 운영을 전제로 하며, 필요 시 `INVITE_CODE` 환경변수로 가입 제한을 켤 수 있게 한다(에이전트 결정: 공개 URL 노출 시 무분별한 가입과 `D:` 디스크 남용 방지용 안전장치).
   - **공유 링크 권한**: 프로젝트 소유자가 공유 링크(`/share/:token`)를 생성하면, 링크를 받은 사람은 **2D/3D 읽기 전용 미리보기 + "내 프로젝트로 복제하기"**만 가능하다(원본 직접 덮어쓰기 불가).
   - **업로드 이미지 접근 제어**: 업로드된 도면 이미지는 프로젝트 소유자 세션(또는 해당 프로젝트의 유효한 공유 토큰)으로만 `/api/layoutstudio/uploads/:id`를 통해 서빙한다. 단일 파일 최대 용량(예: 15MB)과 허용 MIME(`image/png`, `image/jpeg`, `image/webp`)을 서버에서 검증한다.
2. **공유 도면 템플릿 저작권 정책 (에이전트 결정)**
   - 사용자가 만든 도면을 커뮤니티 공유 템플릿으로 공개할 때는 **업로드된 배경 도면 이미지를 자동 제거하고 벡터 구조(벽·문·창문·방·치수) JSON만** 저장·공유한다.
   - 이유: 민간 부동산 평면도 이미지의 무단 재배포(안티골)를 원천 차단하고, 원본 프로젝트 삭제 시 공유 템플릿 이미지가 깨지는 미디어 참조 문제를 없앤다.
3. **온라인 우선 저장 & 충돌 처리 (에이전트 결정)**
   - `openPlan3D`의 기존 `DataStore` 인터페이스(`src/lib/services/datastore.ts`)를 구현하는 `createServerStore()`를 연결한다.
   - 편집 저장은 **온라인 우선(online-primary)**으로 서버 SQLite에 자동 저장(디바운스)되며, 일시적 네트워크 단절 시 브라우저 IndexedDB에 마지막 미저장 드래프트를 임시 보관해 복구를 돕는다.
   - 프로젝트별 단조 증가 `version` 숫자로 낙관적 잠금(optimistic lock)을 수행하고, 다른 기기에서 먼저 수정된 경우 **충돌 대화상자(최신 버전 불러오기 / 사본으로 저장 / 현재 내용으로 덮어쓰기)**를 띄운다.
4. **도면 이미지 분리 저장 (에이전트 결정)**
   - 대용량 Base64 이미지를 프로젝트 JSON에 그대로 넣지 않고 `/api/layoutstudio/uploads`에 파일(`D:\LayoutStudio\data\uploads\`)로 저장한 뒤 URL 참조로 연결해 SQLite 크기와 모바일 로딩 지연을 줄인다.
5. **모바일 반응형 UI 전략 (에이전트 결정)**
   - `< 768px`에서 데스크톱 좌/우 고정 패널을 **하단 바텀시트(가구 카탈로그 / 속성)** + **하단 컴팩트 액션바(가구 추가 / 2D↔3D / 실행취소 / 저장 상태)**로 전환한다.
   - 2D 캔버스 터치(1손가락 선택·이동, 2손가락 핀치 줌·팬)와 선택 오브젝트용 터치 플로팅 바(90° 회전, 복제, 삭제, 치수 수정)를 래퍼 레이어로 제공한다.
6. **업스트림 유지 전략 (에이전트 결정)**
   - LayoutStudio 고유 코드(서버 API, SQLite 저장소, 한국 평형 템플릿, 한국 가구 프리셋, v0.1 JSON 변환기, 모바일 래퍼, 브랜딩)는 `src/lib/layoutstudio/`와 `src/routes/api/layoutstudio/`에 격리해 `openPlan3D` 코어 수정 지점을 최소화한다.
   - 사용하지 않는 Firebase·OpenAI 렌더 키·MCP 브릿지 UI는 기본 숨김 처리한다.
7. **도메인 & 배포 경계 (에이전트 결정)**
   - Cloudflare 도메인 `onestudio.kr`의 서브도메인 기본값은 `layout.onestudio.kr`, 로컬 Node 포트는 `3000`으로 두되 모두 `.env`(`ORIGIN`, `PORT`, `DATA_DIR`, `INVITE_CODE`)로 설정 가능하게 만든다.
   - Phase 4는 **검증된 Windows PowerShell 설치/자동 실행 스크립트 + `cloudflared` ingress 설정 템플릿(기존 터널 추가·신규 터널 생성 모두 안내) + SQLite 일일 백업 스크립트** 제공을 완료 기준으로 삼고, 사용자가 `onestudio` 원격 접속을 허용하면 실제 호스트 배포·헬스체크까지 이어서 검증한다.

---

## 6. 빌더(구현 단계)에 위임하는 사항 (Left to the Builder)

- SQLite 테이블 상세 DDL 및 마이그레이션 구현 (`users`, `sessions`, `projects`, `project_shares`, `shared_templates`, `uploads`).
- `openPlan3D` 내부 `FloorPlanCanvas.svelte`의 포인터/터치 이벤트 연동 방식과 기존 `vitest`/`playwright` 테스트 통과 유지.
- 한국 대표 평형 8~10종의 `openPlan3D` `Project` JSON 좌표·방 라벨·개구부(문/창문) 작성 및 실측 비율 검증 테스트.
- 한국형 가구·가전 프리셋 치수 매핑(기존 `furnitureCatalog.ts` 모델 재사용 + 기본 mm 치수 오버라이드).
- `v0.1.0-alpha` JSON → `openPlan3D` JSON 변환기 구현 및 단위 테스트.
- `onestudio` Windows PC용 PowerShell 배포/서비스 등록/백업 스크립트 및 `cloudflared` 설정 예시 작성.

---

## 7. 단계별 마일스톤 개요

1. **Phase 1 — 저장소 전환 & 단일 서버 구동**: Git 태그 `v0.1.0-alpha` 보존, GitHub 저장소명 `LayoutStudio` 통일, `openPlan3D` 통합, 한국어/미터법 기본값, ONE STUDIO / LayoutStudio 브랜딩, SQLite + 경량 인증 + `createServerStore` 연동, v0.1 JSON 임포터, `/about` 및 하단 법적 고지 모달.
2. **Phase 2 — 아파트 선택 & 한국형 가구**: `/` 시작 화면 개편, 한국 대표 평형 실측 템플릿 8~10종, 한국 주거 가구·가전 프리셋 큐레이션, 벡터 전용 공유 도면 템플릿 및 공유 링크(`/share/:token`) 복제 흐름.
3. **Phase 3 — 모바일·태블릿 터치 UX 최적화**: `< 768px` 하단 바텀시트·컴팩트 액션바, 2D 가구 터치 배치/90° 회전/치수 수정 플로팅 바, 3D 터치 전환 검증(모바일 뷰포트 Playwright 테스트).
4. **Phase 4 — `onestudio` PC (`D:\LayoutStudio`) + `onestudio.kr` Cloudflare Tunnel 배포**: 프로덕션 Node 빌드 검증, Windows 자동 실행·`cloudflared` ingress·SQLite 백업 스크립트 완성(원격 접속 가능 시 실배포 검증까지).
