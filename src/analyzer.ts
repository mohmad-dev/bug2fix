import { classifyBug } from './classifier.js';
import { extractCodeContext } from './context.js';
import { parseStackTrace } from './parser.js';
import type { AnalyzeOptions, Severity, TriageReport } from './types.js';

export const VERSION = '1.0.0';

const SEVERITY_RANK: Record<Severity, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

/** Return true if detected severity meets or exceeds the fail-on threshold. */
export function meetsFailThreshold(severity: Severity, failOn: Severity | 'none'): boolean {
  if (failOn === 'none') return false;
  return SEVERITY_RANK[severity] >= SEVERITY_RANK[failOn];
}

/** Analyze a stack trace, log snippet, or Markdown bug report and return a structured TriageReport. */
export function analyzeBug(input: string, options: AnalyzeOptions = {}): TriageReport {
  const parsed = parseStackTrace(input);
  const classification = classifyBug(parsed, options.title);
  const codeContext = options.repoDir
    ? extractCodeContext(options.repoDir, parsed.primaryFrame, options.contextLines ?? 3)
    : undefined;

  const userFrameCount = parsed.frames.filter((f) => f.isUserCode).length;

  return {
    version: VERSION,
    category: classification.category,
    severity: classification.severity,
    confidence: classification.confidence,
    parsed,
    codeContext,
    fixPlan: classification.fixPlan,
    metadata: {
      inputLength: input.length,
      frameCount: parsed.frames.length,
      userFrameCount,
    },
  };
}
