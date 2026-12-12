# LayoutStudio

**LayoutStudio**는 한국 아파트·주거 공간에 맞춘 2D/3D 평면도 및 가구 배치 웹 플래너입니다.  
실측 축척 도면 이미지 오버레이, 표준 한국형 평면 템플릿, 실시간 3D 뷰어, SPACE 워크스페이스 클라우드 동기화·공유 링크, 모바일 터치 편집을 모두 브라우저에서 제공합니다.

- 운영 도메인: `https://layout.onestudio.kr` (`onestudio` Windows 호스트)
- 기존 v0.1 정적 프로토타입: Git 태그 `v0.1-static-archive` / `v0.1.0-alpha`에 보존됨

---

## 주요 기능

- **한국 아파트·주거 표준 템플릿 8종 & 한국형 가구 프리셋**
  - `23㎡ 원룸`, `40㎡ 투룸 오피스텔`, `59㎡ 3Bay 판상형`, `59㎡ 타워형`, `74㎡ 4Bay 판상형`, `84㎡ 4Bay 판상형`, `84㎡ 타워형`, `102㎡ 4Bay 판상형`
  - 싱글·슈퍼싱글·퀸·킹 침대, 3·4인용 소파, 4·6인용 식탁, 양문형·키친핏 냉장고, 워시타워, 붙박이장 (8자) 등 한국 주거 규격 프리셋 22종
- **도면 이미지 축척 보정 & 2D/3D 편집**
  - PNG/JPEG/WebP 도면 이미지를 업로드한 뒤 `평면도에 맞추기` 도구로 두 지점의 실제 거리를 지정해 실측 스케일로 보정
  - 2D 평면 편집, Three.js 실시간 3D 뷰어, PNG·SVG·PDF·DXF 내보내기
- **로컬 저장 + 선택적 계정 동기화**
  - 비회원 상태에서는 브라우저 IndexedDB에 자동 저장
  - 로그인 시 서버 SQLite WAL(`node:sqlite`) 및 `scrypt` HttpOnly 세션으로 프로젝트·업로드 도면 동기화 (`INVITE_CODE`로 가입 제한 가능, 낙관적 잠금 충돌 복구 다이얼로그 지원)
- **공유 링크 & 벡터 공유 템플릿**
  - 읽기 전용 공유 URL(`/share/<token>`) 발급 및 로그인 사용자 프로젝트 복제
  - 커뮤니티 공유 템플릿 공개 시 업로드된 배경 도면 이미지·사진을 서버/클라이언트 양쪽에서 자동 제외해 벡터 구조만 공유
- **v0.1 JSON 호환 가져오기**
  - 기존 LayoutStudio v0.1 JSON(`mm` 단위) 파일을 cm 기반 2D/3D 프로젝트로 자동 변환
- **모바일·태블릿 터치 UX (`< 768px`)**
  - 하단 액션 바, 한국 추천/전체 검색 가구 바텀 시트, `90° 회전`·`크기`·`복제`·`삭제` 선택 바, 도구 드로어, 핀치 줌·2손가락 팬

---

## 오픈소스 라이선스 (Open Source Credit)

LayoutStudio v2는 퍼미시브 라이선스 오픈소스 프로젝트 **[`laanlabs/openPlan3D`](https://github.com/laanlabs/openPlan3D)** (MIT License, commit `05e792bdbb378dd32e9fbe024636d8cea7a7d13d`)를 코어 2D/3D 엔진으로 통합해 구축했습니다.

- MIT 라이선스 전문: [`THIRD_PARTY_LICENSES/openPlan3D-MIT.txt`](THIRD_PARTY_LICENSES/openPlan3D-MIT.txt)
- 전체 오픈소스 및 `v0.1.0-alpha` 레거시 고지: [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md), [`docs/OPEN_SOURCE_NOTICES.md`](docs/OPEN_SOURCE_NOTICES.md)

---

## 로컬 개발 및 빌드

### 요구 사항

- **Node.js 24 이상** (`.nvmrc` 기준 `24`, `node:sqlite` 내장 모듈 필요)

### 설치 및 실행

```bash
# 1. 의존성 설치 (환경에 NODE_ENV=production이 설정되어 있다면 NPM_CONFIG_INCLUDE=dev 추가)
npm ci

# 2. 개발 서버 실행
npm run dev

# 3. 프로덕션 빌드 (vite.config.ts가 NODE_ENV=production을 필수로 요구함)
NODE_ENV=production npm run build

# 4. 프로덕션 Node 서버 실행
HOST=127.0.0.1 PORT=3000 ORIGIN=http://127.0.0.1:3000 DATA_DIR=./data node build/index.js
```

### 검증 명령어

```bash
npm run check
npm run lint
npx vitest run tests/layoutstudio/
npx playwright test tests/layoutstudio/ --project=chromium
```

---

## Windows 호스트(`onestudio`) & Cloudflare Tunnel 배포

`D:\LayoutStudio`와 `https://layout.onestudio.kr` 운영 배포(PowerShell 설치/업데이트 스크립트, `node:sqlite` 온라인 백업, `cloudflared` ingress 설정)는 아래 문서를 참고하세요.

- 배포 가이드: [`deploy/README.md`](deploy/README.md)
- 환경 변수 템플릿: [`.env.example`](.env.example)
- Windows 배포 스크립트: [`deploy/windows/`](deploy/windows/)

---

## 제작자 및 라이선스

- **Project:** ONESTUDIO
- **Creator:** 용석희 / YONG Seokhee (YONSEI University MIRAE CAMPUS SW '24)
- **Contact:** `yong6330@onestudio.kr` / `yong6330@yonsei.ac.kr`
- **Legal:** [`docs/PRIVACY_POLICY.md`](docs/PRIVACY_POLICY.md), [`docs/TERMS_OF_SERVICE.md`](docs/TERMS_OF_SERVICE.md), [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)
- **License:** MIT (`THIRD_PARTY_LICENSES/openPlan3D-MIT.txt` 및 `package.json` 준수)
