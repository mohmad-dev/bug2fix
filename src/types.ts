export type Ecosystem = 'node' | 'php' | 'python' | 'unknown';

export type BugCategory =
  | 'null-dereference'
  | 'missing-dependency'
  | 'hydration-mismatch'
  | 'database-sql'
  | 'network-connection'
  | 'auth-csrf'
  | 'filesystem-path'
  | 'type-mismatch'
  | 'syntax-parse'
  | 'laravel-http-model'
  | 'async-rejection'
  | 'unknown';

export type Severity = 'critical' | 'high' | 'medium' | 'low';

export type OutputFormat = 'text' | 'json' | 'markdown' | 'github';

export interface StackFrame {
  raw: string;
  file: string;
  line?: number;
  column?: number;
  fn?: string;
  isUserCode: boolean;
}

export interface ParsedError {
  ecosystem: Ecosystem;
  errorType: string;
  message: string;
  frames: StackFrame[];
  primaryFrame?: StackFrame;
  rawSnippet: string;
}

export interface CodeLine {
  line: number;
  text: string;
}

export interface CodeContext {
  file: string;
  startLine: number;
  highlightLine: number;
  lines: CodeLine[];
}

export interface FixPlan {
  summary: string;
  probableCause: string;
  steps: string[];
  verificationChecklist: string[];
  suggestedBranch: string;
  suggestedCommit: string;
  labels: string[];
}

export interface TriageReport {
  version: string;
  category: BugCategory;
  severity: Severity;
  confidence: number;
  parsed: ParsedError;
  codeContext?: CodeContext;
  fixPlan: FixPlan;
  metadata: {
    inputLength: number;
    frameCount: number;
    userFrameCount: number;
  };
}

export interface AnalyzeOptions {
  repoDir?: string;
  contextLines?: number;
  title?: string;
}
