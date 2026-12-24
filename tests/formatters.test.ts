import { describe, expect, it } from 'vitest';
import { analyzeBug } from '../src/analyzer.js';
import { formatReport, generateTemplate } from '../src/formatters.js';

const SAMPLE_TRACE = [
  "TypeError: Cannot read properties of null (reading 'amount')",
  '    at calculateDiscount (src/billing/discount.ts:18:22)',
].join('\n');

describe('formatReport', () => {
  it('renders text, json, markdown, and github formats cleanly', () => {
    const report = analyzeBug(SAMPLE_TRACE);

    const text = formatReport(report, 'text');
    expect(text).toContain('Bug2Fix v1.0.0');
    expect(text).toContain('Severity   : HIGH');
    expect(text).toContain('Suggested Branch : fix/');

    const json = formatReport(report, 'json');
    const parsedJson = JSON.parse(json) as { category: string; severity: string };
    expect(parsedJson.category).toBe('null-dereference');
    expect(parsedJson.severity).toBe('high');

    const md = formatReport(report, 'markdown');
    expect(md).toContain('## Bug2Fix Triage:');
    expect(md).toContain('### Verification Checklist');
    expect(md).toContain('- [ ] ');

    const gh = formatReport(report, 'github');
    expect(gh).toContain('::error title=Bug2Fix (null-dereference),file=src/billing/discount.ts,line=18,col=22::');
  });
});

describe('generateTemplate', () => {
  it('generates both bug and triage markdown templates', () => {
    expect(generateTemplate('bug')).toContain('## Stack Trace / Logs');
    expect(generateTemplate('triage')).toContain('## Verification (RED -> GREEN)');
  });
});
