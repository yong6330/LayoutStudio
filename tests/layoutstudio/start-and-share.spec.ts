import { expect, test } from '@playwright/test';

const PNG_1X1_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function uniqueUser(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

test.describe('LayoutStudio start screen, auth, share clone, and about flow', () => {
  test('opens start screen directly, registers, creates 84㎡ template, shares, publishes template, and clones in fresh context', async ({
    page,
    browser,
  }) => {
    const ownerName = uniqueUser('owner');
    const clonerName = uniqueUser('cloner');

    // 1. Root `/` immediately shows Korean apartment templates (no welcome modal / landing redirect) and LegalFooter
    await page.goto('/');
    await expect(page).toHaveURL(/\/$/);
    const apt84Button = page.getByRole('button', { name: /84㎡ 4Bay 판상형/ });
    await expect(apt84Button).toBeVisible();
    await expect(page.locator('footer').getByRole('link', { name: '이용안내' })).toBeVisible();

    // 2. Register via UI AuthModal
    await page.getByRole('button', { name: /로그인\s*\/\s*회원가입/ }).click();
    const authDialog = page.getByRole('dialog');
    await expect(authDialog).toBeVisible();
    await authDialog.getByRole('button', { name: '회원가입', exact: true }).click();
    await authDialog.getByLabel('닉네임').fill(ownerName);
    await authDialog.getByLabel('비밀번호').fill('password123');
    await authDialog.getByRole('button', { name: /가입하기|회원가입 완료/ }).click();
    await expect(authDialog).toBeHidden();
    await expect(page.locator('header').getByText(ownerName)).toBeVisible();

    // 3. Click "84㎡ 4Bay 판상형" → navigate to `/editor` with canvas rendered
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

    // 4. Create share link from editor top bar
    await page.getByRole('button', { name: /공유 링크/ }).click();
    const shareDialog = page.getByRole('dialog');
    await expect(shareDialog).toBeVisible();
    const shareUrlInput = shareDialog.locator('input[readonly]');
    await expect(shareUrlInput).toHaveValue(/\/share\/[A-Za-z0-9_-]+/);
    const shareUrl = await shareUrlInput.inputValue();
    const sharePath = new URL(shareUrl).pathname;
    await shareDialog.getByRole('button', { name: '닫기', exact: true }).last().click();
    await expect(shareDialog).toBeHidden();

    // 5. Publish vector-only shared template (excluding background images)
    const templateName = `커뮤니티 84A ${Date.now().toString(36)}`;
    await page.getByRole('button', { name: /공유 템플릿으로 공개/ }).click();
    const publishDialog = page.getByRole('dialog');
    await expect(publishDialog).toBeVisible();
    await expect(publishDialog.getByText(/배경 이미지.*제외/)).toBeVisible();
    await publishDialog.getByLabel('템플릿 이름').fill(templateName);
    await publishDialog.getByRole('button', { name: /템플릿 공개/ }).click();
    await expect(publishDialog.getByText(/공개되었습니다/)).toBeVisible();
    await publishDialog.getByRole('button', { name: '닫기', exact: true }).last().click();

    // Verify both synced My Projects entry and published template are visible on `/`
    await page.goto('/');
    await expect(
      page.locator('section[aria-labelledby="ls-my-projects-heading"]').getByText('84㎡ 4Bay 판상형')
    ).toBeVisible();
    await expect(page.getByText(templateName)).toBeVisible();

    // 6. Open `/share/<token>` in a fresh browser context (logged out)
    const freshContext = await browser.newContext();
    try {
      const guestPage = await freshContext.newPage();
      await guestPage.goto(sharePath);
      await expect(guestPage.getByText(/읽기 전용/)).toBeVisible();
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
      await guestAuthDialog.getByRole('button', { name: '회원가입', exact: true }).click();
      await guestAuthDialog.getByLabel('닉네임').fill(clonerName);
      await guestAuthDialog.getByLabel('비밀번호').fill('password123');
      await guestAuthDialog.getByRole('button', { name: /가입하기|회원가입 완료/ }).click();

      await expect(guestPage).toHaveURL(/\/editor\?id=/);
      await expect(guestPage.getByRole('application').locator('canvas').first()).toBeVisible();
    } finally {
      await freshContext.close();
    }
  });

  test('supports 1-click floorplan image upload into BackgroundFitBar and v0.1 JSON import', async ({
    page,
  }) => {
    const username = uniqueUser('imguser');
    await page.goto('/');

    // Register so the upload flow exercises the server project + upload API path
    await page.getByRole('button', { name: /로그인\s*\/\s*회원가입/ }).click();
    const authDialog = page.getByRole('dialog');
    await authDialog.getByRole('button', { name: '회원가입', exact: true }).click();
    await authDialog.getByLabel('닉네임').fill(username);
    await authDialog.getByLabel('비밀번호').fill('password123');
    await authDialog.getByRole('button', { name: /가입하기|회원가입 완료/ }).click();
    await expect(authDialog).toBeHidden();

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

    // 2. "v0.1 JSON 가져오기" converts legacy LayoutStudio v0.1 JSON and opens editor
    await page.goto('/');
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
  });

  test('renders ONE STUDIO, LayoutStudio, and openPlan3D MIT attribution on /about', async ({ page }) => {
    await page.goto('/about');
    await expect(page.locator('#creator').getByText(/ONE STUDIO · 용석희/)).toBeVisible();
    await expect(page.getByRole('heading', { name: /LayoutStudio SPACE/ })).toBeVisible();
    await expect(page.locator('#licenses').getByRole('heading', { name: /openPlan3D/ })).toBeVisible();
    await expect(page.locator('#licenses').getByText('MIT License', { exact: true })).toBeVisible();
  });
});
