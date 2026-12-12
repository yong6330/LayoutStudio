import { expect, test, type Locator, type Page } from '@playwright/test';
import { PNG } from 'pngjs';

const PNG_1X1_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const EXPECTED_FOOTER_LINKS = ['고객지원', '이용안내', '개인정보처리방침', '전체 안내'] as const;
const EXPECTED_FOOTER_HREFS = ['/support', '/about#guide', '/privacy', '/about'] as const;
const LEGACY_EMAIL_PATTERN = new RegExp(`yong6330${'@'}|${'@'}yonsei\\.ac\\.kr`);

function synthesizeMultiRoomPngBuffer(): Buffer {
  const width = 300;
  const height = 220;
  const png = new PNG({ width, height });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = 255;
    png.data[i + 1] = 255;
    png.data[i + 2] = 255;
    png.data[i + 3] = 255;
  }
  const paintRect = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const idx = (y * width + x) * 4;
        png.data[idx] = 20;
        png.data[idx + 1] = 20;
        png.data[idx + 2] = 20;
        png.data[idx + 3] = 255;
      }
    }
  };
  paintRect(24, 24, 276, 29);
  paintRect(24, 190, 276, 195);
  paintRect(24, 24, 29, 195);
  paintRect(271, 24, 276, 195);
  paintRect(170, 24, 175, 195);
  return PNG.sync.write(png);
}

function uniqueUser(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

async function registerViaSignupPage(
  page: Page,
  nickname: string,
  email: string,
  password = 'password123'
) {
  await page.getByLabel(/아이디 \(이메일\)/).fill(email);
  await page.getByLabel(/닉네임/).fill(nickname);
  await page.getByLabel(/^비밀번호 \*/).fill(password);
  await page.getByLabel(/^비밀번호 확인 \*/).fill(password);
  await page.getByLabel('전체 동의').check();
  await page.getByRole('button', { name: '회원가입', exact: true }).click();
}

async function dismissAllSpaceNoticePopups(page: Page) {
  const popup = page.getByRole('dialog');
  await expect(popup).toBeVisible();
  for (let i = 0; i < 4; i++) {
    if ((await popup.count()) === 0) break;
    await popup.getByRole('button', { name: '다시 보지 않기', exact: true }).click();
    await page.waitForTimeout(100);
  }
  await expect(popup).toHaveCount(0);
}

async function registerViaModal(
  authDialog: Locator,
  nickname: string,
  email: string,
  password = 'password123'
) {
  await authDialog.getByRole('button', { name: '회원가입', exact: true }).click();
  await authDialog.getByLabel('닉네임').fill(nickname);
  await authDialog.getByLabel('아이디 (이메일)').fill(email);
  await authDialog.getByLabel('비밀번호').fill(password);
  await authDialog.getByLabel(/이용약관에 동의합니다/).check();
  await authDialog.getByLabel(/개인정보처리방침에 동의합니다/).check();
  await authDialog.getByRole('button', { name: /가입하기|회원가입 완료/ }).click();
}

async function expectStandardFooter(page: Page) {
  const footer = page.locator('footer');
  await expect(footer).toBeVisible();
  await expect(footer.locator('img[alt="ONESTUDIO"]:visible')).toBeVisible();
  const navLinks = footer.getByRole('navigation').getByRole('link');
  await expect(navLinks).toHaveCount(4);
  await expect(navLinks).toHaveText([...EXPECTED_FOOTER_LINKS]);
  for (let i = 0; i < EXPECTED_FOOTER_HREFS.length; i++) {
    await expect(navLinks.nth(i)).toHaveAttribute('href', EXPECTED_FOOTER_HREFS[i]);
  }
}

test.describe('LayoutStudio landing page, auth gate, SPACE dashboard, share clone, and legal pages', () => {
  test('renders landing at /, enforces consent on signup, gates /space & /editor, creates/shares/publishes, logs out, and clones in fresh context', async ({
    page,
    browser,
  }) => {
    const ownerTag = uniqueUser('owner');
    const ownerNick = `별명_${ownerTag}`;
    const ownerEmail = `${ownerTag}@example.com`;
    const clonerTag = uniqueUser('cloner');
    const clonerNick = `복제_${clonerTag}`;
    const clonerEmail = `${clonerTag}@example.com`;

    // 1. Root `/` renders ONESTUDIO LayoutStudio landing page without "LayoutStudio SPACE"
    await page.goto('/');
    await expect(page).toHaveURL(/\/$/);
    await expect(page).toHaveTitle('LayoutStudio');
    await expect(page.getByRole('heading', { name: /도면을 실측 공간으로/ })).toBeVisible();
    const heroStartLink = page.getByRole('link', { name: 'SPACE 시작하기' }).first();
    await expect(heroStartLink).toBeVisible();
    await expect(heroStartLink).toHaveAttribute('href', '/login');
    await expect(page.locator('header').getByRole('link', { name: '고객지원' })).toHaveAttribute('href', '/support');
    await expect(page.locator('header').getByRole('link', { name: '로그인' })).toHaveAttribute('href', '/login');
    await expect(page.locator('header').getByRole('link', { name: '회원가입' })).toHaveAttribute('href', '/signup');
    await expect(page.getByRole('button', { name: /84㎡ 4Bay 판상형/ })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: '2D 실측 편집 + 3D 미리보기' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText('v0.1.0-alpha');
    await expect(page.locator('body')).not.toContainText('Layoutstudio');
    await expect(page.locator('body')).not.toContainText('LayoutStudio SPACE');
    await expect(page.locator('body')).not.toContainText(LEGACY_EMAIL_PATTERN);
    await expect(page.locator('#support a[href^="mailto:"]')).toHaveCount(1);
    await expect(page.locator('#support')).toContainText('admin@onestudio.kr');
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
      'content',
      'https://layoutstudio.onestudio.kr/'
    );
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      /\/assets\/preview-image\.png$/
    );
    await expectStandardFooter(page);

    // 2. Unauthenticated access to `/editor` redirects to `/login?next=%2Feditor`
    await page.goto('/editor');
    await expect(page).toHaveURL(/\/login\?next=%2Feditor$/);
    await expect(page).toHaveTitle('로그인 · LayoutStudio');
    await expect(page.getByRole('heading', { name: '로그인', exact: true })).toBeVisible();
    await expect(page.locator('img[alt="ONESTUDIO"]')).toBeVisible();
    await expect(page.getByRole('link', { name: '고객지원 · 공지사항' })).toHaveAttribute('href', '/support');
    await expect(page.getByRole('link', { name: '랜딩으로 돌아가기' })).toHaveAttribute('href', '/');

    // Backward-compat `/?auth=login&next=%2Fspace` redirects cleanly to `/login?next=%2Fspace`
    await page.goto('/?auth=login&next=%2Fspace');
    await expect(page).toHaveURL(/\/login\?next=%2Fspace$/);

    // 3. Unauthenticated access to `/space` redirects to `/login?next=%2Fspace` -> click signup link
    await page.goto('/space');
    await expect(page).toHaveURL(/\/login\?next=%2Fspace$/);
    await page.getByRole('link', { name: '처음이신가요? 회원가입' }).click();
    await expect(page).toHaveURL(/\/signup\?next=%2Fspace$/);
    await expect(page).toHaveTitle('회원가입 · LayoutStudio');
    await expect(page.getByRole('link', { name: /로그인으로 돌아가기/ })).toHaveAttribute(
      'href',
      '/login?next=%2Fspace'
    );

    // Signup rejects password mismatch & unchecked mandatory checkboxes before calling API
    await page.getByLabel(/아이디 \(이메일\)/).fill(ownerEmail);
    await page.getByLabel(/닉네임/).fill(ownerNick);
    await page.getByLabel(/^비밀번호 \*/).fill('password123');
    await page.getByLabel(/^비밀번호 확인 \*/).fill('different123');
    await expect(page.getByText('비밀번호가 일치하지 않습니다.')).toBeVisible();
    await page.getByRole('button', { name: '회원가입', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText(/비밀번호 확인이 일치하지 않습니다/);

    await page.getByLabel(/^비밀번호 확인 \*/).fill('password123');
    await page.getByRole('button', { name: '회원가입', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText(/동의해야 가입할 수 있습니다/);

    // Check consent checkboxes -> navigates straight to `/space`
    await page.getByLabel(/이용약관 동의/).check();
    await page.getByLabel(/개인정보처리방침 동의/).check();
    await page.getByRole('button', { name: '회원가입', exact: true }).click();

    await expect(page).toHaveURL(/\/space$/);
    await expect(page).toHaveTitle('내 SPACE · LayoutStudio');

    // NoticePopupQueue displays unified v2 major update notice with user's nickname and screenshots
    const noticePopup = page.getByRole('dialog');
    await expect(noticePopup).toBeVisible();
    await expect(
      noticePopup.getByRole('heading', {
        name: /LayoutStudio v2 대규모 업데이트 안내/,
      })
    ).toBeVisible();
    await expect(noticePopup).toContainText(ownerNick);
    await expect(noticePopup.locator('figure img').first()).toBeVisible();
    await expect(noticePopup.getByRole('link', { name: '고객지원에서 보기' })).toHaveAttribute(
      'href',
      '/support?id=major-update-v2-20261213'
    );

    // Clicking "닫기" closes for this visit only; reload re-shows undismissed notice
    await noticePopup.getByRole('button', { name: '닫기', exact: true }).click();
    await expect(noticePopup).toHaveCount(0);

    await page.reload();
    await expect(noticePopup).toBeVisible();
    await expect(
      noticePopup.getByRole('heading', {
        name: /LayoutStudio v2 대규모 업데이트 안내/,
      })
    ).toBeVisible();

    // Clicking "다시 보지 않기" persists dismissal across reload
    await noticePopup.getByRole('button', { name: '다시 보지 않기', exact: true }).click();
    await expect(noticePopup).toHaveCount(0);

    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Authenticated user visiting /login or /signup redirects 303 to /space
    await page.goto('/login');
    await expect(page).toHaveURL(/\/space$/);

    await expect(page.locator('header').getByText(ownerNick)).toBeVisible();
    await expect(page.locator('header')).not.toContainText(ownerEmail);
    await expect(page.locator('header').getByRole('link', { name: '랜딩 페이지' })).toBeVisible();
    await expect(page.locator('header').getByRole('link', { name: /고객지원/ })).toHaveAttribute('href', '/support');
    const apt84Button = page.getByRole('button', { name: /84㎡ 4Bay 판상형/ });
    await expect(apt84Button).toBeVisible();
    await expectStandardFooter(page);

    // 4. Click "84㎡ 4Bay 판상형" → navigate to `/editor` with canvas rendered
    await apt84Button.click();
    await expect(page).toHaveURL(/\/editor\?id=/);
    const canvas = page.getByRole('application').locator('canvas').first();
    await expect(canvas).toBeVisible();

    // Verify manual save succeeds after session sync without false conflict dialog
    await page.getByRole('button', { name: '저장', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Simulate concurrent edit on another device and verify ConflictDialog recovery ("현재 내용으로 덮어쓰기")
    const projectId = new URL(page.url()).searchParams.get('id')!;
    const currentRes = await page.request.get(`/api/layoutstudio/projects/${encodeURIComponent(projectId)}`);
    expect(currentRes.ok()).toBe(true);
    const currentJson = (await currentRes.json()) as {
      project: { version: number; data: Record<string, unknown> };
    };
    const bumpRes = await page.request.put(`/api/layoutstudio/projects/${encodeURIComponent(projectId)}`, {
      data: {
        name: '다른 기기 수정본',
        data: currentJson.project.data,
        expectedVersion: currentJson.project.version,
      },
    });
    expect(bumpRes.ok()).toBe(true);
    await page.getByRole('button', { name: '저장', exact: true }).click();
    const conflictDialog = page.getByRole('dialog');
    await expect(conflictDialog).toBeVisible();
    await expect(conflictDialog.getByText('다른 기기 또는 탭에서 수정되었습니다')).toBeVisible();
    await expect(conflictDialog.getByText(`서버 최신 버전: v${currentJson.project.version + 1}`)).toBeVisible();
    await conflictDialog.getByRole('button', { name: '현재 내용으로 덮어쓰기' }).click();
    await expect(conflictDialog).toBeHidden();

    // 5. Create share link from editor top bar
    await page.getByRole('button', { name: /공유 링크/ }).click();
    const shareDialog = page.getByRole('dialog');
    await expect(shareDialog).toBeVisible();
    const shareUrlInput = shareDialog.locator('input[readonly]');
    await expect(shareUrlInput).toHaveValue(/\/share\/[A-Za-z0-9_-]+/);
    const shareUrl = await shareUrlInput.inputValue();
    const sharePath = new URL(shareUrl).pathname;
    await shareDialog.getByRole('button', { name: '닫기', exact: true }).last().click();
    await expect(shareDialog).toBeHidden();

    // 6. Publish vector-only shared template (excluding background images)
    const templateName = `커뮤니티 84A ${Date.now().toString(36)}`;
    await page.getByRole('button', { name: /공유 템플릿으로 공개/ }).click();
    const publishDialog = page.getByRole('dialog');
    await expect(publishDialog).toBeVisible();
    await expect(publishDialog.getByText(/배경 이미지.*제외/)).toBeVisible();
    await publishDialog.getByLabel('템플릿 이름').fill(templateName);
    await publishDialog.getByRole('button', { name: /템플릿 공개/ }).click();
    await expect(publishDialog.getByText(/공개되었습니다/)).toBeVisible();
    await publishDialog.getByRole('button', { name: '닫기', exact: true }).last().click();

    // Verify synced My Projects entry and published template (displaying nickname, not email) are visible on `/space`
    await page.goto('/space');
    await expect(
      page.locator('section[aria-labelledby="ls-my-projects-heading"]').getByText('84㎡ 4Bay 판상형')
    ).toBeVisible();
    await expect(page.getByText(templateName)).toBeVisible();
    await expect(page.locator('body')).not.toContainText(ownerEmail);

    // Verify signed-in landing `/` shows "내 SPACE 열기", nickname badge, and logout
    await page.goto('/');
    await expect(page.locator('header').getByText(ownerNick)).toBeVisible();
    const openSpaceLink = page.locator('header').getByRole('link', { name: '내 SPACE 열기' });
    await expect(openSpaceLink).toBeVisible();
    await openSpaceLink.click();
    await expect(page).toHaveURL(/\/space$/);

    // Logging out inside `/space` redirects back to `/`
    await page.locator('header').getByRole('button', { name: '로그아웃' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('link', { name: 'SPACE 시작하기' }).first()).toBeVisible();

    // 7. Open `/share/<token>` in a fresh browser context (logged out)
    const freshContext = await browser.newContext();
    try {
      const guestPage = await freshContext.newPage();
      await guestPage.goto(sharePath);
      await expect(guestPage.getByText(/읽기 전용/)).toBeVisible();
      await expect(guestPage.getByText(ownerNick)).toBeVisible();
      await expect(guestPage.locator('body')).not.toContainText(ownerEmail);
      await expect(guestPage.getByRole('application').locator('canvas').first()).toBeVisible();
      await guestPage.getByRole('button', { name: '3D', exact: true }).click();
      await expect(guestPage.getByRole('button', { name: '3D', exact: true })).toHaveClass(/text-slate-800/);
      await expect(guestPage.locator('canvas').first()).toBeVisible();
      await guestPage.getByRole('button', { name: '2D', exact: true }).click();
      await expect(guestPage.getByRole('button', { name: '2D', exact: true })).toHaveClass(/text-slate-800/);
      await expect(guestPage.getByRole('application').locator('canvas').first()).toBeVisible();
      const cloneButton = guestPage.getByRole('button', { name: /내 프로젝트로 복제하기/ });
      await expect(cloneButton).toBeVisible();

      // Clicking clone while logged out prompts AuthModal, then clones and navigates to `/editor?id=<newId>`
      await cloneButton.click();
      const guestAuthDialog = guestPage.getByRole('dialog');
      await expect(guestAuthDialog).toBeVisible();
      await expect(guestAuthDialog.getByText(/내 프로젝트로 복제하려면 로그인/)).toHaveClass(/text-blue-700/);
      await registerViaModal(guestAuthDialog, clonerNick, clonerEmail);

      await expect(guestPage).toHaveURL(/\/editor\?id=/);
      await expect(guestPage.getByRole('application').locator('canvas').first()).toBeVisible();
    } finally {
      await freshContext.close();
    }
  });

  test('supports 1-click floorplan image upload into BackgroundFitBar, v0.1 JSON import, and editor logout redirect', async ({
    page,
  }) => {
    const tag = uniqueUser('imguser');
    await page.goto('/');

    // Register via landing CTA -> /login -> /signup -> lands inside `/space`
    await page.getByRole('link', { name: 'SPACE 시작하기' }).first().click();
    await expect(page).toHaveURL(/\/login$/);
    await page.getByRole('link', { name: '처음이신가요? 회원가입' }).click();
    await expect(page).toHaveURL(/\/signup/);
    await registerViaSignupPage(page, tag, `${tag}@example.com`);
    await expect(page).toHaveURL(/\/space$/);
    await dismissAllSpaceNoticePopups(page);

    // 1. "내 도면 이미지로 시작" opens `/editor` with BackgroundFitBar active
    const imageChooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: /내 도면 이미지로 시작/ }).click();
    const imageChooser = await imageChooserPromise;
    await imageChooser.setFiles({
      name: 'my-floorplan.png',
      mimeType: 'image/png',
      buffer: Buffer.from(PNG_1X1_BASE64, 'base64'),
    });

    await expect(page).toHaveURL(/\/editor\?id=/);
    await expect(page.locator('[data-background-fit]')).toBeVisible();

    // 2. "v0.1 JSON 가져오기" on `/space` converts legacy LayoutStudio v0.1 JSON and opens editor
    await page.goto('/space');
    const legacyPayload = {
      service: 'layoutstudio',
      version: '0.1.0-alpha',
      project: { name: 'v0.1 구버전 도면' },
      workspace: { widthMm: 8000, heightMm: 6000 },
      placements: [
        {
          id: 'p1',
          name: '거실 소파',
          category: 'sofa',
          xMm: 1000,
          yMm: 1200,
          widthMm: 2100,
          depthMm: 900,
          rotationDeg: 0,
        },
      ],
    };
    const jsonChooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: /v0\.1 JSON 가져오기/ }).click();
    const jsonChooser = await jsonChooserPromise;
    await jsonChooser.setFiles({
      name: 'legacy-v01.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(legacyPayload), 'utf8'),
    });

    await expect(page).toHaveURL(/\/editor\?id=/);
    await expect(page.getByRole('application').locator('canvas').first()).toBeVisible();

    // Logging out inside `/editor` redirects back to `/`
    await page.getByRole('button', { name: '로그아웃', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('link', { name: 'SPACE 시작하기' }).first()).toBeVisible();
  });

  test('renders /about, /privacy, and /terms with ONESTUDIO logo, 4-link footer, 6-card labeling, and licenses', async ({
    page,
  }) => {
    // 1. /about ("전체 안내")
    await page.goto('/about');
    await expect(page).toHaveTitle('전체 안내 · LayoutStudio');
    await expect(page.getByRole('heading', { name: 'LayoutStudio 안내 및 법적 고지' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText('LayoutStudio SPACE');
    await expect(page.locator('#support')).toContainText('admin@onestudio.kr');
    await expect(page.locator('body')).not.toContainText(LEGACY_EMAIL_PATTERN);
    await expect(page.locator('#guide')).toContainText('아파트 이름 검색');
    await expect(page.locator('#legal').getByRole('link', { name: /개인정보처리방침/ })).toHaveAttribute('href', '/privacy');
    await expect(page.locator('#legal').getByRole('link', { name: /이용약관/ })).toHaveAttribute('href', '/terms');
    await expect(page.locator('#licenses').getByRole('heading', { name: 'laanlabs/openPlan3D', exact: true })).toBeVisible();
    await expect(page.locator('#licenses').getByRole('heading', { name: /OpenBIM-FloorPlan-AI/ })).toBeVisible();
    await expect(page.locator('#licenses').getByRole('heading', { name: /korean-privacy-terms/ })).toBeVisible();
    await expect(page.locator('#licenses').getByText('MIT License', { exact: true }).first()).toBeVisible();
    await expect(page.locator('#licenses').getByText('Apache-2.0', { exact: true })).toBeVisible();
    await expect(page.locator('#creator').getByText(/ONESTUDIO · 용석희/)).toBeVisible();
    await expect(page.locator('header').getByRole('link', { name: /랜딩 페이지/ })).toHaveAttribute('href', '/');
    await expect(page.locator('header').getByRole('link', { name: /내 SPACE/ })).toHaveAttribute('href', '/space');
    await expectStandardFooter(page);

    // 2. /privacy (6-card labeling + 제1조~제13조 + 구제기관)
    await page.goto('/privacy');
    await expect(page).toHaveTitle('개인정보처리방침 · LayoutStudio');
    await expect(page.getByRole('heading', { name: 'LayoutStudio 개인정보처리방침' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText('LayoutStudio SPACE');
    const itemsCard = page.getByRole('button', { name: /수집 항목/ });
    await expect(itemsCard).toBeVisible();
    await itemsCard.click();
    await expect(page.getByText(/scrypt 단방향 해시/).first()).toBeVisible();
    for (const label of ['처리 목적', '보유 기간', '처리 위탁·국외 경유', '권리 행사', '개인정보 보호책임자']) {
      await expect(page.getByRole('button', { name: new RegExp(label) })).toBeVisible();
    }
    await expect(page.getByRole('heading', { name: /제1조/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: /제13조/ })).toBeVisible();
    await expect(page.getByText(/전송요구권/).first()).toBeVisible();
    await expect(page.getByText(/1833-6972/)).toBeVisible();
    await expectStandardFooter(page);

    // 3. /terms (제1조~제11조)
    await page.goto('/terms');
    await expect(page).toHaveTitle('이용약관 · LayoutStudio');
    await expect(page.getByRole('heading', { name: 'LayoutStudio 이용약관' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText('LayoutStudio SPACE');
    await expect(page.getByRole('heading', { name: /제1조/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: /제11조/ })).toBeVisible();
    await expect(page.getByText(/만 14세 이상/).first()).toBeVisible();
    await expectStandardFooter(page);

    // 4. /support (고객지원 · 공지사항 허브)
    await page.goto('/support');
    await expect(page).toHaveTitle('고객지원 · LayoutStudio');
    await expect(page.getByRole('heading', { name: '공지사항', exact: true })).toBeVisible();
    await expect(page.locator('header').getByRole('link', { name: '로그인' })).toBeVisible();
    const supportToggle = page.getByRole('button', { name: /테마로 전환/ });
    await expect(supportToggle).toBeVisible();
    await expect(page.getByRole('article')).toContainText('전국 46,000+ 아파트 이름 검색');
    const supportImages = page.getByRole('article').locator('figure img');
    await expect(supportImages).toHaveCount(7);
    await expect(supportImages.first()).toBeVisible();
    await expect(page.getByRole('article').locator('figure.max-w-\\[260px\\]')).toHaveCount(1);
    await expect(page.getByText('문의 및 버그 제보', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'admin@onestudio.kr' })).toBeVisible();
    await expectStandardFooter(page);

    // Filter by category and search
    await page.getByLabel('분류').selectOption('이용 안내');
    await expect(page.getByRole('listitem')).toHaveCount(1);
    await expect(page.getByRole('listitem').first()).toContainText('홈 화면에 LayoutStudio 추가하기');

    await page.getByLabel('분류').selectOption('');
    await page.getByLabel('공지 검색').fill('서버 전환');
    await expect(page.getByRole('listitem')).toHaveCount(1);
    await page.getByRole('listitem').getByRole('link').click();
    await expect(
      page.getByRole('article').getByRole('heading', { name: /LayoutStudio v2 대규모 업데이트 안내/ })
    ).toBeVisible();

    // Deep-link ?id=install-guide-20261213 and ?id=major-update-v2-20261213 work directly on load
    await page.goto('/support?id=install-guide-20261213');
    await expect(
      page.getByRole('article').getByRole('heading', { name: /홈 화면에 LayoutStudio 추가하기/ })
    ).toBeVisible();
    await page.goto('/support?id=major-update-v2-20261213');
    await expect(
      page.getByRole('article').getByRole('heading', { name: /LayoutStudio v2 대규모 업데이트 안내/ })
    ).toBeVisible();

    // Mobile viewport check on /login, /signup, /support -> zero horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    for (const mobilePath of ['/login', '/signup', '/support']) {
      await page.goto(mobilePath);
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth, mobilePath).toBeLessThanOrEqual(390);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  test('searches apartment complex, AI-vectorizes PNG floorplan, registers vector floorplan, and re-opens cleanly', async ({
    page,
  }) => {
    const tag = uniqueUser('aptvec');
    let registeredFloorplanId: string | null = null;

    try {
      // 1. Visit `/` -> navigate to `/space` (redirects to `/login?next=%2Fspace`) -> signup -> lands on `/space`
      await page.goto('/');
      await expect(page).toHaveURL(/\/$/);
      await page.goto('/space');
      await expect(page).toHaveURL(/\/login\?next=%2Fspace$/);

      await page.getByRole('link', { name: '처음이신가요? 회원가입' }).click();
      await expect(page).toHaveURL(/\/signup\?next=%2Fspace$/);
      await registerViaSignupPage(page, tag, `${tag}@example.com`);
      await expect(page).toHaveURL(/\/space$/);
      await dismissAllSpaceNoticePopups(page);

      // 2. Search "래미안 원베일리" -> select -> verify area buttons (84㎡) appear
      const aptSection = page.locator('section[aria-labelledby="ls-apt-search-heading"]');
      await expect(aptSection).toBeVisible();
      const searchInput = aptSection.getByLabel('우리 집 아파트 이름으로 도면 찾기');
      await searchInput.fill('래미안 원베일리');

      const raemianCard = aptSection.getByRole('button', { name: /래미안 원베일리/ }).first();
      await expect(raemianCard).toBeVisible();
      await raemianCard.click();

      const detailPanel = aptSection.getByTestId('apt-detail-panel');
      await expect(detailPanel).toBeVisible();
      const area84Btn = detailPanel.getByRole('button', { name: /84㎡/ }).first();
      await expect(area84Btn).toBeVisible();

      // 3. Upload a generated multi-room PNG via "도면 사진 → AI 자동 2D/3D 변환" -> lands in `/editor` with extracted walls
      const chooserPromise = page.waitForEvent('filechooser');
      await detailPanel.getByRole('button', { name: /도면 사진 → AI 자동 2D\/3D 변환/ }).click();
      const chooser = await chooserPromise;
      await chooser.setFiles({
        name: 'onebailey-84.png',
        mimeType: 'image/png',
        buffer: synthesizeMultiRoomPngBuffer(),
      });

      await expect(page).toHaveURL(/\/editor\?id=/);
      await expect(page.getByRole('application').locator('canvas').first()).toBeVisible();

      const vectorizedId = new URL(page.url()).searchParams.get('id')!;
      const savedVecRes = await page.request.get(
        `/api/layoutstudio/projects/${encodeURIComponent(vectorizedId)}`
      );
      expect(savedVecRes.ok()).toBe(true);
      const savedVecJson = (await savedVecRes.json()) as {
        project: {
          data: {
            floors: Array<{
              walls: unknown[];
              rooms: unknown[];
              backgroundImage?: { dataUrl: string; opacity: number; locked: boolean };
            }>;
          };
        };
      };
      expect(savedVecJson.project.data.floors[0].walls.length).toBeGreaterThanOrEqual(5);
      expect(savedVecJson.project.data.floors[0].rooms.length).toBeGreaterThanOrEqual(2);
      expect(savedVecJson.project.data.floors[0].backgroundImage?.opacity).toBe(0.35);
      expect(savedVecJson.project.data.floors[0].backgroundImage?.locked).toBe(true);
      expect(savedVecJson.project.data.floors[0].backgroundImage?.dataUrl).toMatch(
        /^\/api\/layoutstudio\/uploads\//
      );

      // 4. Open "아파트 도면 등록", submit "84㎡ 테스트" -> return to `/space`, search again -> verify & re-open cleanly
      await page.getByRole('button', { name: '아파트 도면 등록', exact: true }).click();
      const registerDialog = page.getByRole('dialog');
      await expect(registerDialog).toBeVisible();
      await expect(registerDialog.getByText('래미안 원베일리')).toBeVisible();
      await expect(
        registerDialog.getByText('배경 도면 이미지는 자동 제거되고 벡터(벽·문·방) 구조만 등록됩니다')
      ).toBeVisible();

      await registerDialog.getByLabel(/평형 표기/).fill('84㎡ 테스트');

      const regResponsePromise = page.waitForResponse(
        (res) =>
          res.url().includes('/api/layoutstudio/apartments/apt_kr_seocho_onebailey/floorplans') &&
          res.request().method() === 'POST'
      );
      await registerDialog.getByRole('button', { name: '단지 도면 등록' }).click();
      const regResponse = await regResponsePromise;
      expect(regResponse.status()).toBe(201);
      const regBody = (await regResponse.json()) as { floorplan: { id: string } };
      registeredFloorplanId = regBody.floorplan.id;

      await expect(registerDialog.getByText(/등록되었습니다/)).toBeVisible();
      await registerDialog.getByRole('link', { name: '내 SPACE에서 보기' }).click();
      await expect(page).toHaveURL(/\/space$/);

      const spaceSearch = page
        .locator('section[aria-labelledby="ls-apt-search-heading"]')
        .getByLabel('우리 집 아파트 이름으로 도면 찾기');
      await spaceSearch.fill('래미안 원베일리');

      const updatedCard = page
        .locator('section[aria-labelledby="ls-apt-search-heading"]')
        .getByRole('button', { name: /래미안 원베일리/ })
        .first();
      await expect(updatedCard.getByText(/등록 도면/)).toBeVisible();
      await updatedCard.click();

      const registeredList = page.locator('section[aria-labelledby="ls-apt-search-heading"]');
      await expect(registeredList.getByText('84㎡ 테스트').first()).toBeVisible();
      await registeredList.getByRole('button', { name: '이 도면으로 시작' }).first().click();

      await expect(page).toHaveURL(/\/editor\?id=/);
      await expect(page.getByRole('application').locator('canvas').first()).toBeVisible();

      const reopenedId = new URL(page.url()).searchParams.get('id')!;
      const reopenedRes = await page.request.get(
        `/api/layoutstudio/projects/${encodeURIComponent(reopenedId)}`
      );
      expect(reopenedRes.ok()).toBe(true);
      const reopenedJson = (await reopenedRes.json()) as {
        project: {
          data: {
            floors: Array<{
              walls: unknown[];
              backgroundImage?: unknown;
            }>;
          };
        };
      };
      expect(reopenedJson.project.data.floors[0].walls.length).toBeGreaterThanOrEqual(5);
      expect(reopenedJson.project.data.floors[0].backgroundImage).toBeUndefined();
    } finally {
      if (registeredFloorplanId) {
        await page.request
          .delete(
            `/api/layoutstudio/apartments/apt_kr_seocho_onebailey/floorplans/${encodeURIComponent(registeredFloorplanId)}`
          )
          .catch(() => {});
      }
    }
  });
});
