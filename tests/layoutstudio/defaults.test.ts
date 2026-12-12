import { describe, it, expect, beforeEach, vi } from 'vitest';
import { get } from 'svelte/store';
import { readFileSync } from 'node:fs';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    get length() { return store.size; },
    key: (index: number) => [...store.keys()][index] ?? null,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
    clear: () => { store.clear(); },
  });
}

describe('LayoutStudio defaults', () => {
  beforeEach(() => {
    vi.resetModules();
    installMemoryLocalStorage();
    localStorage.clear();
  });

  it('defaults initial locale to ko when no saved preference exists', async () => {
    const { resolveInitialLocale, initializeLocale, locale } = await import('$lib/i18n');
    expect(resolveInitialLocale()).toBe('ko');
    await initializeLocale();
    expect(get(locale)).toBe('ko');
  });

  it('respects valid saved o3d_locale and ignores invalid values', async () => {
    localStorage.setItem('o3d_locale', 'en');
    const { resolveInitialLocale } = await import('$lib/i18n');
    expect(resolveInitialLocale()).toBe('en');

    localStorage.setItem('o3d_locale', 'invalid-locale');
    expect(resolveInitialLocale()).toBe('ko');
  });

  it('defaults unit setting to metric', async () => {
    const { projectSettings } = await import('$lib/stores/settings');
    expect(get(projectSettings).units).toBe('metric');
  });

  it('brands app.html as LayoutStudio and preserves openPlan3D MIT notice', () => {
    const appHtml = readFileSync('src/app.html', 'utf8');
    expect(appHtml).toContain('<html lang="ko">');
    expect(appHtml).toContain('<title>LayoutStudio</title>');
    expect(appHtml).not.toContain('LayoutStudio SPACE');
    expect(readFileSync('THIRD_PARTY_NOTICES.md', 'utf8')).toContain('laanlabs/openPlan3D');
    expect(readFileSync('THIRD_PARTY_LICENSES/openPlan3D-MIT.txt', 'utf8')).toContain('MIT');
    expect(readFileSync('src/lib/components/toolbar/TopBar.svelte', 'utf8')).toContain('LayoutStudio');
  });

  it('gates unused upstream Firebase/OpenAI/MCP triggers behind PUBLIC_ENABLE_UPSTREAM_INTEGRATIONS', () => {
    const envSource = readFileSync('src/env.ts', 'utf8');
    expect(envSource).toContain('PUBLIC_ENABLE_UPSTREAM_INTEGRATIONS');

    for (const file of [
      'src/routes/+layout.svelte',
      'src/lib/components/toolbar/TopBar.svelte',
      'src/lib/components/toolbar/SettingsDialog.svelte',
      'src/lib/components/viewer3d/ThreeViewer.svelte',
    ]) {
      expect(readFileSync(file, 'utf8'), file).toContain("PUBLIC_ENABLE_UPSTREAM_INTEGRATIONS === 'true'");
    }
  });
});
