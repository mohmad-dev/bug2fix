import type { OutputFormat, TriageReport } from './types.js';

/** Format a TriageReport as human-readable terminal text. */
export function formatText(report: TriageReport): string {
  const lines: string[] = [];
  const pct = Math.round(report.confidence * 100);

  lines.push(`Bug2Fix v${report.version} — Triage Report`);
  lines.push('='.repeat(44));
  lines.push(`Severity   : ${report.severity.toUpperCase()} (${pct}% confidence)`);
  lines.push(`Category   : ${report.category}`);
  lines.push(`Ecosystem  : ${report.parsed.ecosystem}`);
  lines.push(`Error      : ${report.parsed.errorType}: ${report.parsed.message}`);

  if (report.parsed.primaryFrame) {
    const f = report.parsed.primaryFrame;
    const loc = f.line ? `:${f.line}${f.column ? `:${f.column}` : ''}` : '';
    const fnPart = f.fn ? ` in ${f.fn}` : '';
    lines.push(`Primary    : ${f.file}${loc}${fnPart}`);
  }

  if (report.codeContext) {
    lines.push('');
    lines.push(`Code Context (${report.codeContext.file}:${report.codeContext.highlightLine}):`);
    for (const entry of report.codeContext.lines) {
      const marker = entry.line === report.codeContext.highlightLine ? '>' : ' ';
      lines.push(`  ${marker} ${String(entry.line).padStart(4, ' ')} | ${entry.text}`);
    }
  }

  lines.push('');
  lines.push(`Probable Cause:`);
  lines.push(`  ${report.fixPlan.probableCause}`);

  lines.push('');
  lines.push('Fix Steps:');
  report.fixPlan.steps.forEach((step, idx) => {
    lines.push(`  ${idx + 1}. ${step}`);
  });

  lines.push('');
  lines.push('Verification Checklist:');
  report.fixPlan.verificationChecklist.forEach((item) => {
    lines.push(`  [ ] ${item}`);
  });

  lines.push('');
  lines.push(`Suggested Branch : ${report.fixPlan.suggestedBranch}`);
  lines.push(`Suggested Commit : ${report.fixPlan.suggestedCommit}`);

  return lines.join('\n');
}

/** Format a TriageReport as pretty-printed JSON. */
export function formatJson(report: TriageReport): string {
  return JSON.stringify(report, null, 2);
}

/** Format a TriageReport as GitHub Issue / PR comment Markdown. */
export function formatMarkdown(report: TriageReport): string {
  const lines: string[] = [];
  const pct = Math.round(report.confidence * 100);

  lines.push(`## Bug2Fix Triage: ${report.fixPlan.summary}`);
  lines.push('');
  lines.push(`| Field | Value |`);
  lines.push(`| --- | --- |`);
  lines.push(`| **Severity** | \`${report.severity.toUpperCase()}\` (${pct}% confidence) |`);
  lines.push(`| **Category** | \`${report.category}\` |`);
  lines.push(`| **Ecosystem** | \`${report.parsed.ecosystem}\` |`);
  lines.push(`| **Error** | \`${report.parsed.errorType}: ${report.parsed.message}\` |`);

  if (report.parsed.primaryFrame) {
    const f = report.parsed.primaryFrame;
    const loc = f.line ? `:${f.line}${f.column ? `:${f.column}` : ''}` : '';
    lines.push(`| **Location** | \`${f.file}${loc}\` |`);
  }

  if (report.codeContext) {
    lines.push('');
    lines.push(`### Source Context (\`${report.codeContext.file}:${report.codeContext.highlightLine}\`)`);
    lines.push('```');
    for (const entry of report.codeContext.lines) {
      const marker = entry.line === report.codeContext.highlightLine ? '>' : ' ';
      lines.push(`${marker} ${String(entry.line).padStart(4, ' ')} | ${entry.text}`);
    }
    lines.push('```');
  }

  lines.push('');
  lines.push('### Probable Cause');
  lines.push(report.fixPlan.probableCause);

  lines.push('');
  lines.push('### Fix Plan');
  report.fixPlan.steps.forEach((step, idx) => {
    lines.push(`${idx + 1}. ${step}`);
  });

  lines.push('');
  lines.push('### Verification Checklist');
  report.fixPlan.verificationChecklist.forEach((item) => {
    lines.push(`- [ ] ${item}`);
  });

  lines.push('');
  lines.push(`- **Branch:** \`${report.fixPlan.suggestedBranch}\``);
  lines.push(`- **Commit:** \`${report.fixPlan.suggestedCommit}\``);
  lines.push(`- **Labels:** ${report.fixPlan.labels.map((l) => `\`${l}\``).join(', ')}`);

  return lines.join('\n');
}

/** Format a TriageReport as GitHub Actions workflow annotations plus Markdown summary. */
export function formatGitHub(report: TriageReport): string {
  const level = report.severity === 'critical' || report.severity === 'high' ? 'error' : 'warning';
  const f = report.parsed.primaryFrame;
  const props: string[] = [`title=Bug2Fix (${report.category})`];
  if (f?.file) props.push(`file=${f.file}`);
  if (f?.line) props.push(`line=${f.line}`);
  if (f?.column) props.push(`col=${f.column}`);

  const msg = `${report.parsed.errorType}: ${report.parsed.message} — ${report.fixPlan.summary}`;
  const annotation = `::${level} ${props.join(',')}::${msg.replace(/\r?\n/g, ' ')}`;
  return `${annotation}\n\n${formatMarkdown(report)}`;
}

/** Format a TriageReport using the requested OutputFormat. */
export function formatReport(report: TriageReport, format: OutputFormat): string {
  switch (format) {
    case 'json':
      return formatJson(report);
    case 'markdown':
      return formatMarkdown(report);
    case 'github':
      return formatGitHub(report);
    case 'text':
    default:
      return formatText(report);
  }
}

/** Generate a clean Markdown template for bug reports or triage blueprints. */
export function generateTemplate(type: 'bug' | 'triage'): string {
  if (type === 'triage') {
    return [
      '# Fix Blueprint',
      '',
      '## Root Cause',
      '- ',
      '',
      '## Minimal Fix Scope',
      '- Files:',
      '- Guard / Change:',
      '',
      '## Verification (RED -> GREEN)',
      '- [ ] Failing regression test added before fix',
      '- [ ] Test passes after fix',
      '- [ ] Typecheck & build green',
    ].join('\n');
  }

  return [
    '## Bug Summary',
    'Describe what broke and the expected behavior.',
    '',
    '## Stack Trace / Logs',
    '```',
    'Paste error stack trace here',
    '```',
    '',
    '## Environment',
    '- Runtime / Framework:',
    '- Node / PHP / Python version:',
    '- Steps to reproduce:',
  ].join('\n');
}
