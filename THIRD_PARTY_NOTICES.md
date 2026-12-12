# Third-Party Notices

LayoutStudio (formerly `Layoutstudio`, archived at Git tags `v0.1.0-alpha` and `v0.1-static-archive`) integrates and builds upon open-source software under permissive licenses.

## Core Base Project

### openPlan3D (`laanlabs/openPlan3D`)
- Repository: https://github.com/laanlabs/openPlan3D
- Vendored Branch / Snapshot: `main`
- Upstream Commit SHA: `05e792bdbb378dd32e9fbe024636d8cea7a7d13d`
- Copyright: `Copyright (c) 2026 theLodgeStudio`
- License: MIT
- Full License Text: [THIRD_PARTY_LICENSES/openPlan3D-MIT.txt](THIRD_PARTY_LICENSES/openPlan3D-MIT.txt)
- Usage: Core SvelteKit + Three.js 2D/3D floor plan editor, geometry engine, room/opening modeling, i18n framework, and catalog assets.

## Floorplan AI/CV Vectorizer & Pure-JS Image Decoders

### OpenBIM-FloorPlan-AI (`Chunling1/OpenBIM-FloorPlan-AI`)
- Repository: https://github.com/Chunling1/OpenBIM-FloorPlan-AI
- License: MIT
- Usage: Optional PyTorch UNet/ResNet34 segmentation weights (`M2_DA_FT_v2_best.pt`) and HSV annotation-filtering methodology used in `vectorizer/server.py` and the built-in CV fallback.

### `pngjs`
- Repository: https://github.com/pngjs/pngjs
- Copyright: `Copyright (c) 2015 Luke Page & Original Contributors`
- License: MIT
- Usage: Pure-JavaScript PNG decoding for server-side floorplan vectorization (`src/lib/layoutstudio/server/vectorizer.ts`).

### `jpeg-js`
- Repository: https://github.com/eugeneware/jpeg-js
- Copyright: `Copyright (c) 2014 Eugene Ware`
- License: BSD-3-Clause
- Usage: Pure-JavaScript JPEG decoding for server-side floorplan vectorization (`src/lib/layoutstudio/server/vectorizer.ts`).

## Privacy Policy & Terms Templates

### `korean-privacy-terms` (`kimlawtech/korean-privacy-terms`)
- Repository: https://github.com/kimlawtech/korean-privacy-terms
- Copyright: `Copyright 2026 kimlawtech (SpeciAI) and contributors`
- License: Apache-2.0
- Notice & Legal Disclaimer: [THIRD_PARTY_LICENSES/korean-privacy-terms-NOTICE.txt](THIRD_PARTY_LICENSES/korean-privacy-terms-NOTICE.txt)
- Usage: Reference templates and 6-card labeling summary structure for Korean PIPA (2025.4.21 guidelines / 2026 amendment) privacy policy and FTC-aligned terms of service (`src/lib/layoutstudio/legalContent.ts`, `docs/PRIVACY_POLICY.md`, `docs/TERMS_OF_SERVICE.md`).

## Historical References (`v0.1.0-alpha` Static Archive)

The archived `v0.1.0-alpha` / `v0.1-static-archive` static prototype referenced the following libraries and projects:

### Runtime Libraries (v0.1.0-alpha)
- **Fabric.js** (MIT) — 2D canvas rendering, furniture selection/movement, layer composition
- **Tesseract.js** (Apache-2.0) — OCR-assisted dimension candidate detection
- **Lucide** (ISC) — UI icons

### Reference Projects (v0.1.0-alpha)
- **IndoorJS** (https://github.com/mudin/indoorjs)
- **fabric-schematics** (https://github.com/ajoslin103/fabric-schematics)
- **fabricjs-viewport** (https://github.com/SoftwareBrothers/fabricjs-viewport)
- **OpenSeadragon Fabric Overlay** (https://github.com/rssaini01/openseadragon-fabric-overlay)
- **Design Editor** (https://github.com/roylisto/design-editor)
- **react-floorplanner** (https://github.com/jakeNiemiec/react-floorplanner)
- **Arcada** (https://github.com/mehanix/arcada)
- **blueprint3d-modern** (https://github.com/charmlinn/blueprint3d-modern)
- **blueprint3d** (https://github.com/furnishup/blueprint3d)
- **floor-planner** (https://github.com/paulsonnentag/floor-planner)
- **homemaker** (https://github.com/bayllama/homemaker)

## Rule

- Preserve original license and copyright notices for all permissive open-source projects.
- Do not copy code from projects without a clear permissive license.
- Do not copy GPL code into LayoutStudio.
