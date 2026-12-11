import { describe, expect, it } from 'vitest';
import { sanitizeNextPath } from '$lib/layoutstudio/navigation';

describe('sanitizeNextPath', () => {
  it('allows relative internal paths with query and hash', () => {
    expect(sanitizeNextPath('/space')).toBe('/space');
    expect(sanitizeNextPath('/editor?id=abc-123&fit=1')).toBe('/editor?id=abc-123&fit=1');
    expect(sanitizeNextPath('/about#guide')).toBe('/about#guide');
    expect(sanitizeNextPath('/')).toBe('/');
  });

  it('rejects external URLs, protocol-relative paths, backslashes, and invalid schemes', () => {
    expect(sanitizeNextPath(null)).toBe('/space');
    expect(sanitizeNextPath(undefined)).toBe('/space');
    expect(sanitizeNextPath('')).toBe('/space');
    expect(sanitizeNextPath('//evil.com')).toBe('/space');
    expect(sanitizeNextPath('/\\evil.com')).toBe('/space');
    expect(sanitizeNextPath('/space\\evil')).toBe('/space');
    expect(sanitizeNextPath('https://evil.com/space')).toBe('/space');
    expect(sanitizeNextPath('javascript:alert(1)')).toBe('/space');
    expect(sanitizeNextPath('/space\r\nSet-Cookie: a=1')).toBe('/space');
  });
});
