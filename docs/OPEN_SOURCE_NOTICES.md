# 오픈소스 라이선스 안내

**LayoutStudio**는 MIT 라이선스의 오픈소스 프로젝트 `laanlabs/openPlan3D`를 코어 2D/3D 엔진으로 통합하여 구축되었습니다.

## 코어 오픈소스 베이스

| 이름 | 저장소 | 커밋 SHA | 라이선스 | 비고 |
| --- | --- | --- | --- | --- |
| `laanlabs/openPlan3D` | https://github.com/laanlabs/openPlan3D | `05e792bdbb378dd32e9fbe024636d8cea7a7d13d` | MIT (`Copyright (c) 2026 theLodgeStudio`) | 2D/3D 도면 편집기, 지오메트리 엔진, 다국어(`i18n`), 가구 카탈로그 베이스 |

원본 MIT 라이선스 전문은 [THIRD_PARTY_LICENSES/openPlan3D-MIT.txt](../THIRD_PARTY_LICENSES/openPlan3D-MIT.txt) 및 [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)에 보존되어 있습니다.

## AI/CV 도면 벡터화 및 순수 JS 이미지 디코더

| 이름 | 저장소 | 라이선스 | 용도 |
| --- | --- | --- | --- |
| `Chunling1/OpenBIM-FloorPlan-AI` | https://github.com/Chunling1/OpenBIM-FloorPlan-AI | MIT | 선택적 PyTorch UNet/ResNet34 도면 세그멘테이션 가중치(`M2_DA_FT_v2_best.pt`) 및 HSV 주석 필터링 참조 (`vectorizer/server.py`) |
| `pngjs` | https://github.com/pngjs/pngjs | MIT | 네이티브 바인딩 없는 순수 JavaScript PNG 디코더 |
| `jpeg-js` | https://github.com/eugeneware/jpeg-js | BSD-3-Clause | 네이티브 바인딩 없는 순수 JavaScript JPEG 디코더 |

## 개인정보처리방침·이용약관 템플릿 참조

| 이름 | 저장소 | 라이선스 | 용도 |
| --- | --- | --- | --- |
| `kimlawtech/korean-privacy-terms` | https://github.com/kimlawtech/korean-privacy-terms | Apache-2.0 (`Copyright 2026 kimlawtech (SpeciAI) and contributors`) | 대한민국 「개인정보 보호법」(2025.4.21 지침·2026 개정) 및 공정위 표준약관 기반 참고 초안·라벨링 구조 참조 |

고지 및 면책 전문은 [THIRD_PARTY_LICENSES/korean-privacy-terms-NOTICE.txt](../THIRD_PARTY_LICENSES/korean-privacy-terms-NOTICE.txt)에 보존되어 있습니다.

## `v0.1.0-alpha` 정적 아카이브 당시 주요 라이브러리

정적 웹 앱(`v0.1.0-alpha`, Git 태그 `v0.1-static-archive`로 보존)에서는 다음 오픈소스 라이브러리를 사용했습니다.

| 이름 | 용도 | 라이선스 | 요약 |
| --- | --- | --- | --- |
| Fabric.js | 2D 캔버스 렌더링, 가구 선택/이동, 레이어 구성 | MIT | 저작권 고지와 라이선스 고지를 유지하면 사용, 수정, 배포가 가능한 허용적 라이선스입니다. |
| Tesseract.js | 도면 이미지의 치수 후보 OCR 보조 분석 | Apache-2.0 | 고지와 라이선스 조건을 지키면 사용, 수정, 배포가 가능하며 특허 라이선스 조항을 포함합니다. |
| Lucide | 상단/패널/버튼 아이콘 표시 | ISC | 저작권 및 허가 고지를 포함하면 사용과 배포가 가능한 짧은 허용적 라이선스입니다. |

GPL 계열 또는 라이선스가 불명확한 코드는 LayoutStudio에 직접 복사하지 않았습니다.
