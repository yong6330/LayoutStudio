/**
 * Validate and normalize an internal redirect target path (`next` query param).
 * Only allows single-slash relative internal paths (rejects `//`, `/\`, schemes, and control chars).
 */
export function sanitizeNextPath(raw: string | null | undefined, fallback = '/space'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed || !trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }
  if (/[\x00-\x1f\x7f\\]/.test(trimmed)) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed, 'https://layoutstudio.local');
    if (parsed.origin !== 'https://layoutstudio.local') return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
