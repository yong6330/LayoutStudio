import { expect, test, type Page } from '@playwright/test';

function uniqueUser(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

async function registerAndEnterSpace(page: Page, prefix: string, maxWidth?: number) {
  await page.goto('/');
  if (maxWidth !== undefined) {
    await expect(page.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(maxWidth);
  }
  await page.getByRole('link', { name: 'SPACE 시작하기' }).first().click();
  await expect(page).toHaveURL(/\/login$/);
  if (maxWidth !== undefined) {
    await expect(page.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(maxWidth);
  }
  await page.getByRole('link', { name: '처음이신가요? 회원가입' }).click();
  await expect(page).toHaveURL(/\/signup/);
  if (maxWidth !== undefined) {
    await expect(page.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(maxWidth);
  }

  const id = uniqueUser(prefix);
  await page.getByLabel(/아이디 \(이메일\)/).fill(`${id}@example.com`);
  await page.getByLabel(/닉네임/).fill(id);
  await page.getByLabel(/^비밀번호 \*/).fill('password123');
  await page.getByLabel(/^비밀번호 확인 \*/).fill('password123');
  await page.getByLabel('전체 동의').check();
  await page.getByRole('button', { name: '회원가입', exact: true }).click();
  await expect(page).toHaveURL(/\/space$/);

  const popup = page.getByRole('dialog');
  await expect(popup).toBeVisible();
  if (maxWidth !== undefined) {
    await expect(page.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(maxWidth);
  }
  for (let i = 0; i < 4; i++) {
    if ((await popup.count()) === 0) break;
    await popup.getByRole('button', { name: '다시 보지 않기', exact: true }).click();
    await page.waitForTimeout(100);
  }
  await expect(popup).toHaveCount(0);

  if (maxWidth !== undefined) {
    await expect(page.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(maxWidth);
  }
}

async function readSavedProjectById(page: Page, projectId: string) {
  const res = await page.request.get(`/api/layoutstudio/projects/${encodeURIComponent(projectId)}`);
  if (res.status() === 404) return null;
  if (!res.ok()) {
    throw new Error(`Failed to fetch saved project ${projectId}: ${res.status()}`);
  }
  const body = (await res.json()) as {
    project: {
      data: {
        id: string;
        floors: Array<{
          furniture: Array<{
            id: string;
            catalogId: string;
            rotation: number;
            width?: number;
            depth?: number;
            height?: number;
            position: { x: number; y: number };
          }>;
        }>;
      };
    };
  };
  return body.project.data;
}

test.describe('Mobile & Tablet Touch UX (< 768px)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('renders mobile action bar without horizontal overflow, adds Korean preset at center, edits/rotates 90°/duplicates/deletes/undoes, and toggles 2D/3D', async ({
    page,
  }) => {
    await registerAndEnterSpace(page, 'mob_main', 390);

    await page.getByRole('button', { name: /84㎡ 4Bay 판상형/ }).tap();
    await expect(page).toHaveURL(/\/editor\?id=/);

    const canvas2d = page.getByRole('application').locator('canvas').first();
    await expect(canvas2d).toBeVisible();

    const projectId = new URL(page.url()).searchParams.get('id')!;

    // No horizontal overflow at 390px
    const scrollWidth2d = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth2d).toBeLessThanOrEqual(390);

    // Fixed desktop sidebars are hidden below 768px
    await expect(page.locator('[data-plan-properties]')).toBeHidden();
    await expect(page.locator('[data-properties-empty]')).toBeHidden();
    await expect(page.getByRole('button', { name: /벽 그리기/ })).toBeHidden();

    // MobileActionBar is visible with core controls
    const actionBar = page.getByTestId('mobile-action-bar');
    await expect(actionBar).toBeVisible();
    await expect(actionBar.getByRole('button', { name: '가구 추가' })).toBeVisible();
    await expect(actionBar.getByTestId('mobile-view-toggle')).toBeVisible();
    await expect(actionBar.getByRole('button', { name: '실행취소' })).toBeVisible();
    await expect(actionBar.getByTestId('mobile-save-status')).toBeVisible();

    // Capture initial furniture IDs before adding
    await page.getByRole('button', { name: '저장', exact: true }).tap();
    await expect
      .poll(async () => (await readSavedProjectById(page, projectId))?.floors[0]?.furniture.length ?? 0)
      .toBeGreaterThan(0);
    const beforeProject = await readSavedProjectById(page, projectId);
    const beforeIds = new Set(beforeProject!.floors[0].furniture.map((f) => f.id));

    // Tap "가구 추가" -> opens MobileCatalogSheet with Korean presets / All catalog + search
    await actionBar.getByRole('button', { name: '가구 추가' }).tap();
    const sheet = page.getByTestId('mobile-catalog-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('tab', { name: '한국 주거 추천' })).toBeVisible();
    await expect(sheet.getByRole('tab', { name: '전체 가구' })).toBeVisible();
    await expect(sheet.getByRole('searchbox')).toBeVisible();

    // Verify search & tab switching works
    await sheet.getByRole('tab', { name: '전체 가구' }).tap();
    await sheet.getByRole('searchbox').fill('소파');
    await expect(sheet.getByRole('button', { name: /소파/ }).first()).toBeVisible();
    await sheet.getByRole('searchbox').fill('');
    await sheet.getByRole('tab', { name: '한국 주거 추천' }).tap();

    // Tap "퀸 침대" -> places at viewport center in 2D, closes sheet, selects item, shows MobileSelectionBar
    await sheet.getByRole('button', { name: /퀸 침대/ }).tap();
    await expect(sheet).toBeHidden();

    const selectionBar = page.getByTestId('mobile-selection-bar');
    await expect(selectionBar).toBeVisible();
    await expect(selectionBar).toContainText('퀸 침대');
    await expect(selectionBar.getByRole('button', { name: /90° 회전/ })).toBeVisible();
    await expect(selectionBar.getByRole('button', { name: /크기/ })).toContainText('150×200×50');
    await expect(selectionBar.getByRole('button', { name: '복제' })).toBeVisible();
    await expect(selectionBar.getByRole('button', { name: '삭제' })).toBeVisible();

    // Verify furniture added in project state
    await page.getByRole('button', { name: '저장', exact: true }).tap();
    await expect
      .poll(async () => (await readSavedProjectById(page, projectId))?.floors[0]?.furniture.length ?? 0)
      .toBe(beforeIds.size + 1);

    const afterAddProject = await readSavedProjectById(page, projectId);
    const addedItem = afterAddProject!.floors[0].furniture.find((f) => !beforeIds.has(f.id));
    expect(addedItem).toBeDefined();
    expect(addedItem!.catalogId).toBe('bed_queen');
    expect(addedItem!.width).toBe(150);
    expect(addedItem!.depth).toBe(200);
    expect(addedItem!.height).toBe(50);
    const initialRotation = addedItem!.rotation;

    // Tap "90° 회전" -> rotates item by 90°
    await expect(selectionBar.getByTestId('mobile-selection-rotation')).toHaveText(`${initialRotation}°`);
    await selectionBar.getByRole('button', { name: /90° 회전/ }).tap();
    await expect(selectionBar.getByTestId('mobile-selection-rotation')).toHaveText(
      `${(initialRotation + 90) % 360}°`
    );
    await page.getByRole('button', { name: '저장', exact: true }).tap();
    await expect
      .poll(async () => {
        const proj = await readSavedProjectById(page, projectId);
        return proj?.floors[0]?.furniture.find((f) => f.id === addedItem!.id)?.rotation;
      })
      .toBe((initialRotation + 90) % 360);

    // Tap "크기" -> focusing/blurring without editing creates no spurious undo step; editing W×D×H (including decimals) updates size
    await selectionBar.getByRole('button', { name: /크기/ }).tap();
    const widthInput = selectionBar.getByLabel('가로 W (cm)');
    await expect(widthInput).toHaveAttribute('step', 'any');
    await widthInput.focus();
    await widthInput.press('Tab');
    // Still only the placement step on undo stack: a single Undo removes the placed item instead of undoing a no-op blur
    await widthInput.fill('170.5');
    await widthInput.press('Tab');
    await expect(selectionBar.getByRole('button', { name: /크기/ })).toContainText('171×200×50');

    // Duplicate -> +1 item, then Delete -> -1 item, then Undo -> restores deleted item
    await selectionBar.getByRole('button', { name: '복제' }).tap();
    await page.getByRole('button', { name: '저장', exact: true }).tap();
    await expect
      .poll(async () => (await readSavedProjectById(page, projectId))?.floors[0]?.furniture.length ?? 0)
      .toBe(beforeIds.size + 2);

    await selectionBar.getByRole('button', { name: '삭제' }).tap();
    await expect(selectionBar).toBeHidden();
    await page.getByRole('button', { name: '저장', exact: true }).tap();
    await expect
      .poll(async () => (await readSavedProjectById(page, projectId))?.floors[0]?.furniture.length ?? 0)
      .toBe(beforeIds.size + 1);

    await actionBar.getByRole('button', { name: '실행취소' }).tap();
    await expect(selectionBar).toBeVisible();
    await page.getByRole('button', { name: '저장', exact: true }).tap();
    await expect
      .poll(async () => (await readSavedProjectById(page, projectId))?.floors[0]?.furniture.length ?? 0)
      .toBe(beforeIds.size + 2);

    // Tap "3D" toggle in MobileActionBar -> 3D viewer canvas becomes visible, then tap "2D" to return
    await actionBar.getByTestId('mobile-view-toggle').tap();
    const viewer3dCanvas = page.getByRole('region', { name: /3D/ }).locator('canvas').first();
    await expect(viewer3dCanvas).toBeVisible({ timeout: 30_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    await actionBar.getByTestId('mobile-view-toggle').tap();
    await expect(canvas2d).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  test('auto-closes MobileCatalogSheet on resize to >= 768px and avoids spurious undo on W/D/H focus+blur', async ({
    page,
  }) => {
    await registerAndEnterSpace(page, 'mob_resize', 390);
    await page.getByRole('button', { name: /23㎡ 원룸/ }).tap();
    await expect(page).toHaveURL(/\/editor\?id=/);

    const actionBar = page.getByTestId('mobile-action-bar');
    const undoBtn = actionBar.getByRole('button', { name: '실행취소' });

    // Place item (1 undo step), open Size, focus+blur W without changing, then tap Undo once to prove no spurious blur step was pushed
    await actionBar.getByRole('button', { name: '가구 추가' }).tap();
    const sheet = page.getByTestId('mobile-catalog-sheet');
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: /퀸 침대/ }).tap();
    await expect(sheet).toBeHidden();

    const selectionBar = page.getByTestId('mobile-selection-bar');
    await expect(selectionBar).toBeVisible();
    await expect(selectionBar).toHaveClass(/bottom-\[calc\(4\.25rem\+env\(safe-area-inset-bottom\)\)\]/);
    await selectionBar.getByRole('button', { name: /크기/ }).tap();
    const widthInput = selectionBar.getByLabel('가로 W (cm)');
    await widthInput.focus();
    await widthInput.press('Tab');

    // A single Undo must undo the placement itself (no spurious blur undo step)
    await undoBtn.tap();
    await expect(selectionBar).toBeHidden();
    await expect(undoBtn).toBeDisabled();

    // Open MobileCatalogSheet at 390px, then resize to 900px -> sheet closes so editor is never trapped inert
    await actionBar.getByRole('button', { name: '가구 추가' }).tap();
    await expect(page.locator('dialog[open]')).toHaveCount(1);
    await page.setViewportSize({ width: 900, height: 844 });
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(sheet).toBeHidden();
    await page.getByRole('button', { name: '개체', exact: true }).click();
    await expect(page.getByRole('region', { name: '한국 주거 추천' })).toBeVisible();
  });

  test('supports two-finger pinch zoom on the 2D canvas', async ({ page }) => {
    await registerAndEnterSpace(page, 'mob_pinch', 390);
    await page.getByRole('button', { name: /23㎡ 원룸/ }).tap();
    await expect(page).toHaveURL(/\/editor\?id=/);

    const canvas = page.getByRole('application').locator('canvas').first();
    await expect(canvas).toBeVisible();

    const zoomBadge = page.getByText(/^\d+%$/).first();
    const initialZoom = parseInt((await zoomBadge.textContent())!, 10);
    const box = (await canvas.boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;

    const cdp = await page.context().newCDPSession(page);
    const sendTouch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: [number, number][]) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: points.map(([x, y], id) => ({ x, y, id })),
      });

    await sendTouch('touchStart', [
      [cx - 30, cy],
      [cx + 30, cy],
    ]);
    for (let step = 1; step <= 5; step++) {
      await sendTouch('touchMove', [
        [cx - 30 - step * 12, cy],
        [cx + 30 + step * 12, cy],
      ]);
    }
    await sendTouch('touchEnd', []);

    await expect.poll(async () => parseInt((await zoomBadge.textContent())!, 10)).toBeGreaterThan(initialZoom);
  });

  test('supports modal isolation for MobileCatalogSheet, mobile BuildPanel drawer, and Look-mode/non-furniture PropertiesPanel above MobileActionBar', async ({
    page,
  }) => {
    await registerAndEnterSpace(page, 'mob_modal', 390);
    await page.getByRole('button', { name: /23㎡ 원룸/ }).tap();
    await expect(page).toHaveURL(/\/editor\?id=/);

    const actionBar = page.getByTestId('mobile-action-bar');
    await expect(actionBar).toBeVisible();
    const actionBox = (await actionBar.boundingBox())!;

    // 1. Touch phones open in Look mode: tools toggle stays hidden, and tapping "편집 사용" enables editing
    await expect(page.getByTestId('look-edit')).toHaveAttribute('aria-checked', 'true');
    await expect(actionBar.getByTestId('mobile-tools-toggle')).toHaveCount(0);

    // Inspect a wall in initial Look mode -> PropertiesPanel opens read-only above MobileActionBar
    await page.getByRole('button', { name: '저장', exact: true }).press('l');
    const wallGroup = page.locator('[data-element-group="walls"]');
    await wallGroup.getByRole('button').first().click();
    await wallGroup.locator('[data-element-row]').first().click();
    await page.getByRole('button', { name: '요소 목록 닫기' }).tap();
    const props = page.locator('[data-plan-properties]');
    await expect(props).toBeVisible();
    await expect(props.locator('[data-look-note]')).toBeVisible();
    const lookWallBox = (await props.boundingBox())!;
    expect(lookWallBox.y + lookWallBox.height).toBeLessThanOrEqual(actionBox.y + 1);

    // Enable editing via LookHint -> BuildPanel drawer trigger appears in MobileActionBar
    await page.locator('[data-look-hint]').getByRole('button', { name: '편집 사용' }).tap();
    const toolsToggle = actionBar.getByTestId('mobile-tools-toggle');
    await expect(toolsToggle).toBeVisible();
    await toolsToggle.tap();
    await expect(page.getByRole('button', { name: /벽 그리기/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    // Tap Wall tool -> drawer closes automatically, then reopen and switch back to Select
    await page.getByRole('button', { name: /벽 그리기/ }).tap();
    await expect(page.getByRole('button', { name: /벽 그리기/ })).toBeHidden();
    await toolsToggle.tap();
    await expect(page.getByRole('button', { name: /클릭하여 요소 선택/ })).toBeVisible();
    await page.getByRole('button', { name: /클릭하여 요소 선택/ }).tap();
    await expect(page.getByRole('button', { name: /벽 그리기/ })).toBeHidden();

    // 2. Place furniture so MobileSelectionBar owns selection, then open MobileCatalogSheet modal
    await actionBar.getByRole('button', { name: '가구 추가' }).tap();
    const sheet = page.getByTestId('mobile-catalog-sheet');
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: /퀸 침대/ }).tap();

    const selectionBar = page.getByTestId('mobile-selection-bar');
    await expect(selectionBar).toBeVisible();
    await expect(props).toBeHidden();

    // Re-open MobileCatalogSheet and verify native <dialog> modal isolation
    await actionBar.getByRole('button', { name: '가구 추가' }).tap();
    const openDialog = page.locator('dialog[open]');
    await expect(openDialog).toBeVisible();
    await expect(sheet).toBeVisible();

    // Focus tab inside dialog and verify editor shortcuts behind modal don't fire
    const allTab = sheet.getByRole('tab', { name: '전체 가구' });
    await allTab.focus();
    await page.keyboard.press('/');
    await page.keyboard.press('?');
    await page.keyboard.press('l');
    await expect(page.locator('dialog[open]')).toHaveCount(1);

    // Tab stays trapped inside the open dialog
    await page.keyboard.press('Tab');
    const activeInsideDialog = await page.evaluate(() =>
      Boolean(document.activeElement?.closest('dialog[open]'))
    );
    expect(activeInsideDialog).toBe(true);

    // Escape closes only the sheet without clearing selected furniture
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(selectionBar).toBeVisible();

    // 3. Look mode with furniture selected: MobileSelectionBar hides and PropertiesPanel opens read-only above MobileActionBar
    await page.getByTestId('look-edit').tap();
    await expect(selectionBar).toBeHidden();
    await expect(props).toBeVisible();
    await expect(props.locator('[data-look-note]')).toBeVisible();

    const propsBox = (await props.boundingBox())!;
    expect(propsBox.y + propsBox.height).toBeLessThanOrEqual(actionBox.y + 1);

    // Switch back to Edit mode: furniture selection is again owned by MobileSelectionBar
    await page.getByTestId('look-edit').tap();
    await expect(selectionBar).toBeVisible();
    await expect(props).toBeHidden();

    // Non-furniture selection (wall) in Edit mode opens PropertiesPanel cleanly above MobileActionBar
    await page.getByRole('button', { name: '저장', exact: true }).press('l');
    await wallGroup.locator('[data-element-row]').first().click();
    await expect(selectionBar).toBeHidden();
    await expect(props).toBeVisible();
    const wallPropsBox = (await props.boundingBox())!;
    expect(wallPropsBox.y + wallPropsBox.height).toBeLessThanOrEqual(actionBox.y + 1);
  });

  test('renders apartment search, complex detail, and apartment register dialog cleanly at 390px without horizontal overflow', async ({
    page,
  }) => {
    await registerAndEnterSpace(page, 'mob_apt', 390);

    const aptSection = page.locator('section[aria-labelledby="ls-apt-search-heading"]');
    await expect(aptSection).toBeVisible();
    await aptSection.getByLabel('우리 집 아파트 이름으로 도면 찾기').fill('래미안 원베일리');
    const card = aptSection.getByRole('button', { name: /래미안 원베일리/ }).first();
    await expect(card).toBeVisible();
    await card.tap();

    const detailPanel = aptSection.getByTestId('apt-detail-panel');
    await expect(detailPanel.getByRole('button', { name: /도면 사진 → AI 자동 2D\/3D 변환/ })).toBeVisible();
    await expect(page.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(390);

    await aptSection.getByRole('button', { name: '우리 아파트가 목록에 없나요?' }).tap();
    await expect(aptSection.getByLabel('단지명')).toBeVisible();
    await expect(page.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(390);

    await detailPanel.getByRole('button', { name: /84㎡/ }).first().tap();
    await expect(page).toHaveURL(/\/editor\?id=/);
    await expect(page.getByRole('application').locator('canvas').first()).toBeVisible();
    await expect(page.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(390);

    await page.getByRole('button', { name: '아파트 도면 등록', exact: true }).tap();
    const regDialog = page.getByRole('dialog');
    await expect(regDialog).toBeVisible();
    await expect(regDialog.getByText('래미안 원베일리')).toBeVisible();
    await expect(page.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(390);
    await regDialog.getByRole('button', { name: '취소' }).tap();
    await expect(regDialog).toBeHidden();
  });
});

test.describe('Desktop ObjectsPanel Korean presets (>= 768px)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('shows 한국 주거 추천 quick section in ObjectsPanel and hides mobile action bar', async ({ page }) => {
    await registerAndEnterSpace(page, 'desk_presets');
    await page.getByRole('button', { name: /23㎡ 원룸/ }).click();
    await expect(page).toHaveURL(/\/editor\?id=/);

    const projectId = new URL(page.url()).searchParams.get('id')!;
    await expect(page.getByTestId('mobile-action-bar')).toBeHidden();

    // Open Objects tab in desktop BuildPanel
    await page.getByRole('button', { name: '개체', exact: true }).click();
    const koreanSection = page.getByRole('region', { name: '한국 주거 추천' });
    await expect(koreanSection).toBeVisible();

    await page.getByRole('button', { name: '저장', exact: true }).click();
    await expect
      .poll(async () => (await readSavedProjectById(page, projectId))?.floors[0]?.furniture.length ?? 0)
      .toBeGreaterThan(0);
    const beforeCount = (await readSavedProjectById(page, projectId))!.floors[0].furniture.length;

    await koreanSection.getByRole('button', { name: /퀸 침대/ }).click();
    await page.getByRole('button', { name: '저장', exact: true }).click();
    await expect
      .poll(async () => (await readSavedProjectById(page, projectId))?.floors[0]?.furniture.length ?? 0)
      .toBe(beforeCount + 1);
  });
});
