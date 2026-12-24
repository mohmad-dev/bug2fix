import { describe, expect, it } from 'vitest';
import { meetsFailThreshold } from '../src/analyzer.js';
import { classifyBug } from '../src/classifier.js';
import { parseStackTrace } from '../src/parser.js';

describe('classifyBug', () => {
  it.each([
    [
      'null-dereference',
      'high',
      "TypeError: Cannot read properties of undefined (reading 'email')\n    at checkout (src/checkout.ts:10:5)",
    ],
    [
      'missing-dependency',
      'high',
      "Error [ERR_MODULE_NOT_FOUND]: Cannot find module './utils/price' imported from src/index.js",
    ],
    [
      'hydration-mismatch',
      'high',
      'Error: Hydration failed because the initial UI does not match what was rendered on the server.\n    at Header (src/Header.tsx:12:4)',
    ],
    [
      'database-sql',
      'critical',
      'Illuminate\\Database\\QueryException: SQLSTATE[23505]: Unique violation: duplicate key value violates unique constraint',
    ],
    [
      'network-connection',
      'high',
      'Error: connect ECONNREFUSED 127.0.0.1:6379\n    at TCPConnectWrap.afterConnect (src/redis.ts:14:9)',
    ],
    [
      'auth-csrf',
      'high',
      'Illuminate\\Session\\TokenMismatchException: CSRF token mismatch.',
    ],
    [
      'filesystem-path',
      'medium',
      "Error: ENOENT: no such file or directory, open 'storage/invoices/inv.pdf'",
    ],
    [
      'laravel-http-model',
      'medium',
      'Illuminate\\Database\\Eloquent\\ModelNotFoundException: No query results for model [App\\Models\\Order] 99.',
    ],
    [
      'syntax-parse',
      'medium',
      'SyntaxError: Unexpected token < in JSON at position 0\n    at JSON.parse (<anonymous>)',
    ],
  ] as const)('classifies %s with expected severity %s', (expectedCategory, expectedSeverity, trace) => {
    const parsed = parseStackTrace(trace);
    const result = classifyBug(parsed);
    expect(result.category).toBe(expectedCategory);
    expect(result.severity).toBe(expectedSeverity);
    expect(result.confidence).toBeGreaterThan(0.8);
    expect(result.fixPlan.steps.length).toBeGreaterThanOrEqual(2);
    expect(result.fixPlan.verificationChecklist.length).toBeGreaterThanOrEqual(1);
    expect(result.fixPlan.suggestedBranch).toMatch(/^fix\/[a-z0-9-]+$/);
  });

  it('sanitizes custom title into branch slug and falls back cleanly on unknown errors', () => {
    const parsed = parseStackTrace('WeirdCustomFailure: unexpected state 999');
    const result = classifyBug(parsed, 'Fix Cart Total: Discount % Crash!!');
    expect(result.category).toBe('unknown');
    expect(result.confidence).toBeLessThan(0.5);
    expect(result.fixPlan.suggestedBranch).toBe('fix/fix-cart-total-discount-crash');
  });
});

describe('meetsFailThreshold', () => {
  it('evaluates severity ordering accurately', () => {
    expect(meetsFailThreshold('critical', 'high')).toBe(true);
    expect(meetsFailThreshold('high', 'high')).toBe(true);
    expect(meetsFailThreshold('medium', 'high')).toBe(false);
    expect(meetsFailThreshold('critical', 'none')).toBe(false);
  });
});
