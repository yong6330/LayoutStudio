import { randomUUID } from 'node:crypto';
import { unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb, resolveDataDir } from '$lib/layoutstudio/server/db';

const NO_STORE = { 'Cache-Control': 'no-store' };

function assertDirWritable(dir: string): void {
  // Probe real create+unlink rather than accessSync(..., W_OK), which does not reflect Windows ACLs.
  const probePath = join(dir, `.health-${randomUUID()}`);
  writeFileSync(probePath, '', { flag: 'wx' });
  unlinkSync(probePath);
}

export const GET: RequestHandler = async () => {
  const timestamp = new Date().toISOString();
  try {
    const dataDir = resolveDataDir();
    getDb(dataDir).prepare('SELECT 1 AS ok').get();
    assertDirWritable(dataDir);
    assertDirWritable(join(dataDir, 'uploads'));
    return json({ ok: true, db: 'ok', timestamp }, { status: 200, headers: NO_STORE });
  } catch {
    return json({ ok: false, db: 'error', timestamp }, { status: 503, headers: NO_STORE });
  }
};
