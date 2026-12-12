import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

function getFreePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close();
        reject(new Error('Failed to allocate free port'));
        return;
      }
      const { port } = addr;
      server.close((err) => {
        if (err) reject(err);
        else resolvePort(port);
      });
    });
  });
}

async function stopChild(child: ChildProcess | null): Promise<void> {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  await new Promise<void>((resolveExit) => {
    const forceTimer = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill('SIGKILL');
      }
    }, 5000);
    child.once('exit', () => {
      clearTimeout(forceTimer);
      resolveExit();
    });
    child.kill('SIGTERM');
  });
}

describe('Production Node server smoke test', () => {
  const buildEntry = resolve(process.cwd(), 'build', 'index.js');
  let serverProcess: ChildProcess | null = null;
  let dataDir = '';
  let baseUrl = '';
  let stdoutLog = '';
  let stderrLog = '';

  beforeAll(async () => {
    expect(
      existsSync(buildEntry),
      `Missing production bundle at ${buildEntry}. Run NODE_ENV=production npm run build first.`
    ).toBe(true);

    const port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    dataDir = mkdtempSync(join(tmpdir(), 'ls-prod-smoke-'));

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      DATA_DIR: dataDir,
      ORIGIN: 'https://layout.onestudio.kr',
      BODY_SIZE_LIMIT: '20M',
    };
    delete env.INVITE_CODE;

    serverProcess = spawn(process.execPath, [buildEntry], {
      cwd: process.cwd(),
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    serverProcess.stdout?.on('data', (chunk) => {
      stdoutLog += String(chunk);
    });
    serverProcess.stderr?.on('data', (chunk) => {
      stderrLog += String(chunk);
    });

    const deadline = Date.now() + 15_000;
    let ready = false;
    while (Date.now() < deadline) {
      if (serverProcess.exitCode !== null) {
        throw new Error(
          `Production server exited early (${serverProcess.exitCode}).\nstdout: ${stdoutLog}\nstderr: ${stderrLog}`
        );
      }
      try {
        const res = await fetch(`${baseUrl}/api/layoutstudio/health`);
        if (res.status === 200) {
          ready = true;
          break;
        }
      } catch {
        // Server still starting
      }
      await new Promise((r) => setTimeout(r, 150));
    }

    if (!ready) {
      throw new Error(
        `Timed out waiting for ${baseUrl}/api/layoutstudio/health.\nstdout: ${stdoutLog}\nstderr: ${stderrLog}`
      );
    }
  }, 20_000);

  afterAll(async () => {
    await stopChild(serverProcess);
    serverProcess = null;
    if (dataDir) {
      rmSync(dataDir, { recursive: true, force: true });
      dataDir = '';
    }
  });

  it('returns 200 { ok: true, db: "ok" } from /api/layoutstudio/health and initializes DATA_DIR', async () => {
    const res = await fetch(`${baseUrl}/api/layoutstudio/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = (await res.json()) as { ok: boolean; db: string; timestamp: string };
    expect(body).toEqual({
      ok: true,
      db: 'ok',
      timestamp: expect.any(String),
    });
    expect(existsSync(join(dataDir, 'layoutstudio.db'))).toBe(true);
    expect(existsSync(join(dataDir, 'uploads'))).toBe(true);
  });

  it('serves GET / with 200 HTML containing LayoutStudio and OG metadata', async () => {
    const res = await fetch(`${baseUrl}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/text\/html/);
    const html = await res.text();
    expect(html).toContain('<title>LayoutStudio</title>');
    expect(html).not.toContain('LayoutStudio SPACE');
    expect(html).toContain('https://layoutstudio.onestudio.kr/');
    expect(html).toContain('/assets/preview-image.png');
    expect(html).not.toContain('v0.1.0-alpha');

    const cssRes = await fetch(`${baseUrl}/styles/landing.css`);
    expect(cssRes.status).toBe(200);
    const imgRes = await fetch(`${baseUrl}/assets/preview-image.png`);
    expect(imgRes.status).toBe(200);
  });

  it('redirects unauthenticated GET /space and GET /editor to /login?next=... and supports /?auth=login compat', async () => {
    const spaceRes = await fetch(`${baseUrl}/space`, { redirect: 'manual' });
    expect(spaceRes.status).toBe(303);
    expect(spaceRes.headers.get('location')).toBe('/login?next=%2Fspace');

    const editorRes = await fetch(`${baseUrl}/editor?id=test-1`, { redirect: 'manual' });
    expect(editorRes.status).toBe(303);
    expect(editorRes.headers.get('location')).toBe('/login?next=%2Feditor%3Fid%3Dtest-1');

    const legacyCompatRes = await fetch(`${baseUrl}/?auth=login&next=%2Fspace`, { redirect: 'manual' });
    expect(legacyCompatRes.status).toBe(303);
    expect(legacyCompatRes.headers.get('location')).toBe('/login?next=%2Fspace');

    for (const [path, expectedTitle] of [
      ['/login', '로그인 · LayoutStudio'],
      ['/signup', '회원가입 · LayoutStudio'],
      ['/support', '고객지원 · LayoutStudio'],
    ] as const) {
      const res = await fetch(`${baseUrl}${path}`);
      expect(res.status, path).toBe(200);
      const html = await res.text();
      expect(html, path).toContain(`<title>${expectedTitle}</title>`);
      expect(html, path).not.toContain('LayoutStudio SPACE');
    }
  });

  it('accepts POST requests matching ORIGIN=https://layout.onestudio.kr', async () => {
    const res = await fetch(`${baseUrl}/api/layoutstudio/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://layout.onestudio.kr',
      },
      body: JSON.stringify({
        nickname: '스모크유저',
        email: 'smokeuser@example.com',
        password: 'password123',
        agreedTerms: true,
        agreedPrivacy: true,
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      user: { nickname: string; email: string | null };
    };
    expect(body.user.nickname).toBe('스모크유저');
    expect(body.user.email).toBe('smokeuser@example.com');
  });
});
