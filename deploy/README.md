# LayoutStudio v2 Windows (`D:\LayoutStudio`) & Cloudflare Tunnel (`layout.onestudio.kr`) 배포 가이드

이 문서는 상시 가동 중인 Windows PC(`onestudio`)의 `D:\LayoutStudio`에 LayoutStudio v2 Node 서버를 설치·운영하고, Cloudflare Tunnel(`cloudflared`)을 통해 `https://layout.onestudio.kr`로 연결하는 절차를 안내합니다.

---

## 1. 사전 요구사항

- **OS:** Windows 10 / 11 (관리자 권한 PowerShell)
- **Node.js:** **24 LTS 이상** (`.nvmrc` 기준 `24`, 내장 `node:sqlite` 모듈 및 `backup()` API 사용)
- **Git for Windows**
- **Cloudflare Tunnel (`cloudflared`)** (`onestudio.kr` 도메인 권한 보유)

설치 확인:

```powershell
node -v   # v24.x 이상이어야 함
git --version
cloudflared --version
```

---

## 2. 환경 변수 (`.env`)

`deploy\windows\install.ps1` 실행 시 `.env.example`이 `D:\LayoutStudio\.env`로 복사됩니다. 필요 시 값을 수정하세요.

| 변수 | 기본값 | 설명 |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Cloudflare Tunnel 뒤 루프백 바인드 주소 |
| `PORT` | `3000` | Node 서버 포트 (`cloudflared` ingress와 일치해야 함) |
| `ORIGIN` | `https://layout.onestudio.kr` | SvelteKit CSRF Origin 검증용 공개 HTTPS 출처 |
| `DATA_DIR` | `D:\LayoutStudio\data` | `layoutstudio.db`(SQLite WAL) 및 `uploads/` 저장 경로 |
| `BODY_SIZE_LIMIT` | `20M` | 대용량 도면 이미지 업로드 및 스냅샷 저장 한도 |
| `INVITE_CODE` | *(빈 값)* | 설정 시 회원가입에 해당 초대 코드 입력을 필수로 요구 |

> **빌드 환경 주의 (`NODE_ENV`):**  
> `npm ci` 단계에서는 `vite`와 `@sveltejs/adapter-node` 같은 `devDependencies`가 필요하므로 `NODE_ENV`가 비어 있어야(또는 `NPM_CONFIG_INCLUDE=dev`) 합니다. 반면 `npm run build`와 프로덕션 서버 실행은 `vite.config.ts` 규칙상 반드시 `NODE_ENV=production`이어야 합니다. `install.ps1`, `update.ps1`, `run-server.ps1`는 이를 자동으로 분리 처리합니다.

---

## 3. 최초 설치 (`D:\LayoutStudio`)

**관리자 권한 PowerShell**에서 실행합니다.

### 방법 A: 원격 클론부터 한 번에 설치

```powershell
Set-Location D:\
git clone https://github.com/yong6330/LayoutStudio.git D:\LayoutStudio
cd D:\LayoutStudio
powershell -ExecutionPolicy Bypass -File .\deploy\windows\install.ps1
```

(`install.ps1` 단독 실행 시에도 `D:\LayoutStudio`가 없으면 `yong6330/LayoutStudio` `main` 브랜치를 자동 클론합니다.)

### `install.ps1`가 수행하는 작업

1. `node` 버전(`>= 24`), `git`, `npm` 확인
2. `D:\LayoutStudio\.env` 생성(`.env.example` 기반) 및 `D:\LayoutStudio\data`, `D:\LayoutStudio\data\uploads`, `D:\LayoutStudio\backups` 폴더 생성
3. `npm ci` 후 `NODE_ENV=production npm run build` 실행
4. Windows 작업 스케줄러(Task Scheduler)에 두 작업 등록 (`SYSTEM` 권한, 별도 서드파티 서비스 매니저 불필요):
   - **`LayoutStudioServer`**: 부팅 시 자동 실행(`run-server.ps1`), 비정상 종료 시 1분 간격 자동 재시작, 실행 시간 제한 없음
   - **`LayoutStudioBackup`**: 매일 `03:30` 온라인 SQLite 백업 실행(`backup-sqlite.ps1`)
5. `LayoutStudioServer` 시작 후 `http://127.0.0.1:3000/api/layoutstudio/health`에서 `{"ok":true,"db":"ok"}` 응답 확인

---

## 4. Cloudflare Tunnel (`layout.onestudio.kr`) 연결

`onestudio` PC의 상황에 따라 아래 두 가지 중 하나를 선택하세요.

### 시나리오 A: 기존 `cloudflared` 터널에 `layout.onestudio.kr` 추가

이미 `onestudio.kr`의 다른 서비스를 위해 `cloudflared`가 동작 중인 경우입니다.

1. 기존 설정 파일 위치를 확인합니다.
   - Windows 서비스 모드(일반적): `C:\ProgramData\cloudflared\config.yml`
   - 사용자 실행 모드: `C:\Users\<USER>\.cloudflared\config.yml`
2. `config.yml`의 `ingress:` 목록에서 **마지막 `- service: http_status:404` 규칙 바로 위**에 아래 항목을 추가합니다.
   *(참고 템플릿: [`deploy/windows/cloudflared-ingress.example.yml`](windows/cloudflared-ingress.example.yml))*

   ```yaml
   ingress:
     - hostname: layout.onestudio.kr
       service: http://127.0.0.1:3000
     # 기존 onestudio.kr 서비스 규칙들...
     - service: http_status:404
   ```

   > **주의:** `- service: http_status:404` 아래에 호스트를 추가하면 라우팅되지 않거나 검증 오류가 발생합니다.

3. Cloudflare DNS에 `layout.onestudio.kr` CNAME을 연결합니다.

   ```powershell
   cloudflared tunnel route dns <기존-터널-이름-또는-UUID> layout.onestudio.kr
   ```

   *(또는 Cloudflare 대시보드 → `onestudio.kr` DNS → `CNAME` / 이름 `layout` / 대상 `<TUNNEL-UUID>.cfargotunnel.com` / Proxy ON)*

4. 설정 검증 후 `cloudflared` 서비스를 재시작합니다.

   ```powershell
   cloudflared tunnel ingress validate
   Restart-Service cloudflared
   ```

### 시나리오 B: 새 `cloudflared` 터널 생성 및 `onestudio.kr` DNS CNAME 등록

`onestudio` PC에 `cloudflared` 터널을 처음 구성하는 경우입니다.

1. Cloudflare 계정 로그인 및 터널 생성:

   ```powershell
   cloudflared tunnel login
   cloudflared tunnel create onestudio-layout
   ```

   출력된 `<TUNNEL-UUID>`와 자격 증명 JSON 파일 경로(`C:\Users\<USER>\.cloudflared\<TUNNEL-UUID>.json`)를 확인합니다. 서비스 모드로 실행할 경우 `C:\ProgramData\cloudflared\`로 JSON과 `config.yml`을 복사합니다.

2. [`deploy/windows/cloudflared-ingress.example.yml`](windows/cloudflared-ingress.example.yml)을 `C:\ProgramData\cloudflared\config.yml`로 복사한 뒤 `<TUNNEL-UUID>`와 `credentials-file` 경로를 실제 값으로 수정합니다.

3. `onestudio.kr` DNS CNAME 레코드를 생성합니다.

   ```powershell
   cloudflared tunnel route dns onestudio-layout layout.onestudio.kr
   ```

4. 설정 검증 및 Windows 서비스 등록·시작:

   ```powershell
   cloudflared tunnel ingress validate
   cloudflared service install
   Start-Service cloudflared
   ```

---

## 5. 업데이트 (`deploy\windows\update.ps1`)

`origin/main`의 최신 변경 사항을 반영하고 빌드·재시작까지 한 번에 수행합니다.

```powershell
powershell -ExecutionPolicy Bypass -File D:\LayoutStudio\deploy\windows\update.ps1
```

수행 순서:
1. `git fetch origin` + `git pull --ff-only origin main`
2. 기존 `LayoutStudioServer` 태스크 및 `node.exe` 프로세스 중지 (파일 잠금 방지)
3. `npm ci` + `NODE_ENV=production npm run build`
4. `LayoutStudioServer` 태스크 시작 및 `http://127.0.0.1:3000/api/layoutstudio/health` 검증

---

## 6. SQLite 온라인 백업 및 복구 (`deploy\windows\backup-sqlite.ps1`)

LayoutStudio 서버가 WAL 모드로 실행 중인 상태에서도 안전하게 일관된 스냅샷을 생성합니다.

### 수동 실행

```powershell
powershell -ExecutionPolicy Bypass -File D:\LayoutStudio\deploy\windows\backup-sqlite.ps1
```

- Node 내장 `node:sqlite`의 `backup()` API로 `D:\LayoutStudio\backups\layoutstudio-YYYYMMDD.db` 생성 (`.tmp` 파일 작성 후 원자적 교체)
- 14일(`-RetentionDays 14`)이 지난 백업 파일 자동 정리
- 업로드된 도면 원본 이미지는 `D:\LayoutStudio\data\uploads\`에 저장되므로 필요 시 해당 디렉터리도 함께 백업하세요.

### 백업 복원 절차

```powershell
Stop-ScheduledTask -TaskName LayoutStudioServer
Copy-Item D:\LayoutStudio\backups\layoutstudio-YYYYMMDD.db D:\LayoutStudio\data\layoutstudio.db -Force
Remove-Item D:\LayoutStudio\data\layoutstudio.db-wal, D:\LayoutStudio\data\layoutstudio.db-shm -ErrorAction SilentlyContinue
Start-ScheduledTask -TaskName LayoutStudioServer
```

---

## 7. 운영 상태 확인 및 문제 해결

```powershell
# 로컬 헬스 체크
Invoke-RestMethod http://127.0.0.1:3000/api/layoutstudio/health

# 외부 도메인 헬스 체크 (Cloudflare Tunnel 경유)
Invoke-RestMethod https://layout.onestudio.kr/api/layoutstudio/health

# Windows 예약 작업 상태 확인
Get-ScheduledTask -TaskName LayoutStudio* | Select-Object TaskName, State

# 포그라운드 직접 실행으로 서버 로그 확인 시
Stop-ScheduledTask -TaskName LayoutStudioServer
powershell -ExecutionPolicy Bypass -File D:\LayoutStudio\deploy\windows\run-server.ps1
```
