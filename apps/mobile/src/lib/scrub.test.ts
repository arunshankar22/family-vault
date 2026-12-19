import { describe, expect, it } from 'vitest';
import { scrub } from './scrub';

describe('crash report scrubbing', () => {
  it('removes share-link keys, query strings, emails, long values and numbers', () => {
    const out = scrub(
      'Failed https://familyvault-test.fly.dev/s/123#k=c2VjcmV0LWtleS1ieXRlcy1oZXJlLTEyMzQ1Njc4OTA ' +
        'GET /v1/x?token=abc priya@example.com acct 062-000 12345678 key=QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo0123456789',
    );
    expect(out).not.toContain('c2VjcmV0');
    expect(out).not.toContain('token=abc');
    expect(out).not.toContain('priya@example.com');
    expect(out).not.toContain('12345678');
    expect(out).not.toContain('062-000');
    expect(out).not.toContain('QUJDREVG');
    expect(out).toContain('[email]');
  });
  it('keeps the shape of a stack trace and caps length', () => {
    expect(scrub('TypeError: undefined is not a function\n    at render (home.tsx:12:3)')).toContain('TypeError: undefined is not a function');
    expect(scrub('word '.repeat(2000), 100)).toHaveLength(100);
  });
});
