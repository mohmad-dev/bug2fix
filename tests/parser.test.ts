import { describe, expect, it } from 'vitest';
import { extractTraceFromMarkdown, isUserCodePath, parseStackTrace } from '../src/parser.js';

describe('isUserCodePath', () => {
  it('filters out dependency and internal runtime paths', () => {
    expect(isUserCodePath('node_modules/next/dist/server.js')).toBe(false);
    expect(isUserCodePath('node:internal/process/task_queues')).toBe(false);
    expect(isUserCodePath('/var/www/vendor/laravel/framework/src/Pipeline.php')).toBe(false);
    expect(isUserCodePath('/usr/lib/python3.11/json/__init__.py')).toBe(false);
    expect(isUserCodePath('src/services/order.ts')).toBe(true);
    expect(isUserCodePath('C:\\app\\src\\checkout.ts')).toBe(true);
  });
});

describe('extractTraceFromMarkdown', () => {
  it('picks the stack trace block over narrative prose or config blocks', () => {
    const md = [
      '## Bug Report',
      'Here is my package.json:',
      '```json',
      '{ "name": "demo" }',
      '```',
      '',
      'Here is the crash:',
      '```text',
      'TypeError: Cannot read properties of undefined (reading "id")',
      '    at CheckoutPage (src/app/checkout/page.tsx:24:11)',
      '```',
    ].join('\n');

    const extracted = extractTraceFromMarkdown(md);
    expect(extracted).toContain('TypeError: Cannot read properties of undefined');
    expect(extracted).toContain('src/app/checkout/page.tsx:24:11');
  });
});

describe('parseStackTrace', () => {
  it('parses Node.js / Next.js stack traces and selects first user frame', () => {
    const trace = [
      "TypeError: Cannot read properties of undefined (reading 'total')",
      '    at renderWithHooks (node_modules/react-dom/cjs/react-dom.development.js:14985:18)',
      '    at OrderSummary (D:\\project\\src\\components\\OrderSummary.tsx:42:15)',
      '    at processTicksAndRejections (node:internal/process/task_queues:95:5)',
    ].join('\n');

    const parsed = parseStackTrace(trace);
    expect(parsed.ecosystem).toBe('node');
    expect(parsed.errorType).toBe('TypeError');
    expect(parsed.message).toContain("Cannot read properties of undefined (reading 'total')");
    expect(parsed.frames).toHaveLength(3);
    expect(parsed.primaryFrame?.file).toBe('D:\\project\\src\\components\\OrderSummary.tsx');
    expect(parsed.primaryFrame?.line).toBe(42);
    expect(parsed.primaryFrame?.column).toBe(15);
    expect(parsed.primaryFrame?.fn).toBe('OrderSummary');
  });

  it('parses PHP / Laravel stack traces', () => {
    const trace = [
      '[2026-12-24 10:15:00] local.ERROR: Illuminate\\Database\\QueryException: SQLSTATE[42S02]: Base table or view not found: 1146 Table "orders" does not exist',
      '#0 /var/www/vendor/laravel/framework/src/Illuminate/Database/Connection.php(712): Illuminate\\Database\\Connection->runQueryCallback()',
      '#1 /var/www/app/Http/Controllers/OrderController.php(58): Illuminate\\Database\\Eloquent\\Builder->get()',
    ].join('\n');

    const parsed = parseStackTrace(trace);
    expect(parsed.ecosystem).toBe('php');
    expect(parsed.errorType).toBe('Illuminate\\Database\\QueryException');
    expect(parsed.frames).toHaveLength(2);
    expect(parsed.primaryFrame?.file).toBe('/var/www/app/Http/Controllers/OrderController.php');
    expect(parsed.primaryFrame?.line).toBe(58);
  });

  it('parses Python tracebacks with trailing exception line', () => {
    const trace = [
      'Traceback (most recent call last):',
      '  File "/usr/lib/python3.11/site-packages/uvicorn/main.py", line 410, in main',
      '  File "app/services/billing.py", line 89, in charge_customer',
      "AttributeError: 'NoneType' object has no attribute 'stripe_id'",
    ].join('\n');

    const parsed = parseStackTrace(trace);
    expect(parsed.ecosystem).toBe('python');
    expect(parsed.errorType).toBe('AttributeError');
    expect(parsed.message).toContain("'NoneType' object has no attribute 'stripe_id'");
    expect(parsed.primaryFrame?.file).toBe('app/services/billing.py');
    expect(parsed.primaryFrame?.line).toBe(89);
    expect(parsed.primaryFrame?.fn).toBe('charge_customer');
  });

  it('handles empty or unstructured error text gracefully', () => {
    const parsed = parseStackTrace('Something went wrong without stack frames');
    expect(parsed.ecosystem).toBe('unknown');
    expect(parsed.errorType).toBe('UnknownError');
    expect(parsed.frames).toHaveLength(0);
    expect(parsed.primaryFrame).toBeUndefined();
  });
});
