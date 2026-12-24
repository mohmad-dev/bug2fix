import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { extractCodeContext, redactSecrets } from '../src/context.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('redactSecrets', () => {
  it('redacts inline API keys, tokens, and password assignments', () => {
    expect(redactSecrets('const k = "sk_live_51NxSecretKeyValue1234";')).toContain('sk_live_[REDACTED]');
    expect(redactSecrets('const gh = "ghp_1234567890abcdef";')).toContain('ghp_[REDACTED]');
    expect(redactSecrets('Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig')).toContain(
      'Bearer [REDACTED]',
    );
    expect(redactSecrets('DB_PASSWORD=super_secret_pw')).toBe('DB_PASSWORD=[REDACTED]');
  });
});

describe('extractCodeContext', () => {
  it('reads surrounding source lines and redacts secrets', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bug2fix-ctx-'));
    tempDirs.push(dir);
    const srcDir = path.join(dir, 'src');
    fs.mkdirSync(srcDir, { recursive: true });
    fs.writeFileSync(
      path.join(srcDir, 'pay.ts'),
      [
        'export function charge(user: { id?: string }) {',
        '  const stripeKey = "sk_live_1234567890abcdef";',
        '  const id = user.id.trim();',
        '  return `${stripeKey}:${id}`;',
        '}',
      ].join('\n'),
      'utf8',
    );

    const ctx = extractCodeContext(
      dir,
      {
        raw: 'at charge (src/pay.ts:3:21)',
        file: 'src/pay.ts',
        line: 3,
        column: 21,
        isUserCode: true,
      },
      2,
    );

    expect(ctx).toBeDefined();
    expect(ctx?.highlightLine).toBe(3);
    expect(ctx?.lines[0]?.line).toBe(1);
    expect(ctx?.lines.find((l) => l.line === 2)?.text).toContain('sk_live_[REDACTED]');
    expect(ctx?.lines.find((l) => l.line === 3)?.text).toContain('user.id.trim()');
  });

  it('blocks path traversal outside repoDir', () => {
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'bug2fix-trav-'));
    tempDirs.push(parent);
    const repoDir = path.join(parent, 'repo');
    fs.mkdirSync(repoDir);
    fs.writeFileSync(path.join(parent, 'secret.txt'), 'secret line 1\nsecret line 2\n', 'utf8');

    const ctx = extractCodeContext(
      repoDir,
      {
        raw: 'at leak (../secret.txt:1:1)',
        file: '../secret.txt',
        line: 1,
        isUserCode: true,
      },
      1,
    );

    expect(ctx).toBeUndefined();
  });
});
